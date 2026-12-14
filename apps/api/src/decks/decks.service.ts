import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';
import { ContentNode, Deck, isElement, normalizeDeck, sampleDeck } from '@pm-deck/shared';
import { SupabaseService } from '../supabase/supabase.service';
import { AssetsService } from '../assets/assets.module';
import { ActivityService } from '../activity/activity.module';
import { DECKS_DIR, DeckStore, DeckSummary, FileDeckStore, SupabaseDeckStore } from './deck-stores';

const validId = (id: string) => /^[a-z0-9-]+$/i.test(id);

/** e.g. "Doreen Group" → "doreen-group-k3x9". */
export function newDeckId(clientName: string): string {
  const slug = clientName
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${slug || 'deck'}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Decks live in Supabase when it is configured, otherwise in JSON files (milestone 1).
 * The first time Supabase is used with an empty `decks` table, every JSON deck in
 * data/decks is imported (plus the sample deck if there are none).
 */
@Injectable()
export class DecksService {
  private readonly log = new Logger('Decks');
  private readonly store: DeckStore;
  private seeded: Promise<void> | null = null;

  constructor(
    private readonly supabase: SupabaseService,
    private readonly assets: AssetsService,
    private readonly activity: ActivityService,
  ) {
    this.store = supabase.configured ? new SupabaseDeckStore(supabase) : new FileDeckStore();
    this.log.log(`Deck store: ${supabase.configured ? 'Supabase' : 'JSON files (data/decks)'}`);
  }

  async list(): Promise<DeckSummary[]> {
    await this.ensureSeed();
    const decks = await this.store.list();
    return decks.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(id: string): Promise<Deck> {
    if (!validId(id)) throw new BadRequestException('Invalid deck id');
    await this.ensureSeed();
    const deck = await this.store.get(id);
    if (!deck) throw new NotFoundException(`Deck ${id} not found`);
    return normalizeDeck(deck);
  }

  async save(id: string, deck: Deck, actor: string): Promise<Deck> {
    if (!validId(id)) throw new BadRequestException('Invalid deck id');
    if (!deck || deck.id !== id || !Array.isArray(deck.slides)) {
      throw new BadRequestException('Body must be a deck with a matching id');
    }
    await this.ensureSeed();
    const existed = (await this.store.get(id)) !== null;
    const saved = await this.write(deck);
    await this.activity.record(actor, existed ? 'deck.updated' : 'deck.created', 'deck', id, {
      title: saved.title,
      client: saved.client?.name,
      via: saved.createdVia,
    });
    return saved;
  }

  /** Save a brand-new deck (deck builder, duplicate). Fails if the id is taken. */
  async create(deck: Deck, actor: string, from: 'builder' | 'duplicate'): Promise<Deck> {
    if (!validId(deck.id)) throw new BadRequestException('Invalid deck id');
    await this.ensureSeed();
    if (await this.store.get(deck.id)) throw new BadRequestException(`Deck ${deck.id} already exists`);
    const saved = await this.write({ ...deck, createdBy: deck.createdBy || actor });
    await this.activity.record(actor, 'deck.created', 'deck', saved.id, {
      title: saved.title,
      client: saved.client?.name,
      via: saved.createdVia,
      from,
    });
    return saved;
  }

  async duplicate(id: string, actor: string): Promise<Deck> {
    const source = await this.get(id);
    return this.create(
      {
        ...source,
        id: newDeckId(source.client.name),
        title: `${source.title} (copy)`,
        createdBy: actor,
        createdVia: 'web',
      },
      actor,
      'duplicate',
    );
  }

  async remove(id: string, actor: string): Promise<{ ok: true }> {
    const deck = await this.get(id);
    await this.store.remove(id);
    await this.activity.record(actor, 'deck.deleted', 'deck', id, { title: deck.title, client: deck.client?.name });
    return { ok: true };
  }

  async reset(id: string): Promise<Deck> {
    if (id !== sampleDeck.id) throw new NotFoundException('Only the sample deck can be reset');
    return this.write(sampleDeck);
  }

  private async write(deck: Deck): Promise<Deck> {
    let next: Deck = { ...normalizeDeck(deck), updatedAt: new Date().toISOString() };
    if (this.supabase.configured) next = await this.moveDataUrlsToStorage(next);
    return this.store.put(next);
  }

  /** Uploaded images used to be stored inline as data URLs; store them as files instead. */
  private async moveDataUrlsToStorage(deck: Deck): Promise<Deck> {
    const walk = async (node: ContentNode): Promise<ContentNode> => {
      if (Array.isArray(node)) return Promise.all(node.map(walk));
      if (isElement(node)) {
        if (node.kind === 'image' && node.src.startsWith('data:')) {
          return { ...node, src: await this.assets.uploadDataUrl(node.src, 'decks') };
        }
        return node;
      }
      if (node && typeof node === 'object') {
        const out: Record<string, ContentNode> = {};
        for (const [k, v] of Object.entries(node)) out[k] = await walk(v);
        return out;
      }
      return node;
    };
    const slides = await Promise.all(
      deck.slides.map(async (s) => ({ ...s, content: (await walk(s.content)) as typeof s.content })),
    );
    return { ...deck, slides };
  }

  private ensureSeed(): Promise<void> {
    this.seeded ??= this.seed().catch((err) => {
      this.seeded = null; // retry on the next request
      throw err;
    });
    return this.seeded;
  }

  private async seed() {
    if ((await this.store.count()) > 0) return;
    if (!this.supabase.configured) {
      await this.store.put(sampleDeck);
      return;
    }
    const files = await fs.readdir(DECKS_DIR).catch(() => [] as string[]);
    let imported = 0;
    for (const name of files.filter((n) => n.endsWith('.json'))) {
      try {
        const raw = JSON.parse(await fs.readFile(path.join(DECKS_DIR, name), 'utf8')) as Deck;
        if (!raw?.id || !validId(raw.id) || !Array.isArray(raw.slides)) continue;
        const saved = await this.store.put(
          await this.moveDataUrlsToStorage({ ...normalizeDeck(raw), updatedAt: raw.updatedAt || new Date().toISOString() }),
        );
        await this.activity.record(saved.createdBy || 'Someone', 'deck.imported', 'deck', saved.id, {
          title: saved.title,
          client: saved.client?.name,
          via: saved.createdVia,
        });
        imported++;
      } catch (err) {
        // Stop instead of skipping: seeding the sample now would make the table non-empty
        // and this deck would never be imported. The next request retries the import.
        throw new ServiceUnavailableException(
          `Could not import ${name} into Supabase: ${(err as Error).message}. Has \`npm run db:migrate\` been run?`,
        );
      }
    }
    if (!imported) await this.store.put(await this.moveDataUrlsToStorage(sampleDeck));
    this.log.log(`Seeded Supabase with ${imported || 'the sample'} deck${imported === 1 ? '' : 's'}`);
  }
}
