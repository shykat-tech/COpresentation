import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';
import {
  ContentNode,
  Deck,
  DeckVersion,
  enforceAdminLocks,
  isElement,
  normalizeDeck,
  sampleDeck,
} from '@pm-deck/shared';
import { SupabaseService } from '../supabase/supabase.service';
import { AssetsService } from '../assets/assets.module';
import { ActivityService } from '../activity/activity.module';
import { named, type ActorRef } from '../common/actor';
import { DECKS_DIR, DeckStore, DeckSummary, FileDeckStore, SupabaseDeckStore } from './deck-stores';
import { FileVersionStore, SupabaseVersionStore, VersionStore } from './version-stores';

/** Autosave snapshots: at most one per this interval while editing, and the newest this many are kept. */
const AUTO_VERSION_EVERY_MS = 10 * 60_000;
const AUTO_VERSIONS_KEPT = 40;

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
  private readonly versions: VersionStore;
  private seeded: Promise<void> | null = null;

  constructor(
    private readonly supabase: SupabaseService,
    private readonly assets: AssetsService,
    private readonly activity: ActivityService,
  ) {
    this.store = supabase.configured ? new SupabaseDeckStore(supabase) : new FileDeckStore();
    this.versions = supabase.configured ? new SupabaseVersionStore(supabase) : new FileVersionStore();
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

  /** `admin`: the person saving is an admin (only admins change brand-locked elements). */
  async save(id: string, deck: Deck, actor: ActorRef, admin = true): Promise<Deck> {
    if (!validId(id)) throw new BadRequestException('Invalid deck id');
    if (!deck || deck.id !== id || !Array.isArray(deck.slides)) {
      throw new BadRequestException('Body must be a deck with a matching id');
    }
    await this.ensureSeed();
    const before = await this.store.get(id);
    const existed = before !== null;
    // Keep the state from before this burst of edits, so "go back to before I changed that" always works.
    if (before) await this.autoVersion(before, actor);
    // Who created it is the server's record, never the client's: keep it from before (or this person, if new).
    const createdById = before ? before.createdById : (actor.id ?? undefined);
    const checked = admin ? deck : enforceAdminLocks(before, deck);
    const saved = await this.write({ ...checked, createdById });
    await this.activity.record(actor, existed ? 'deck.updated' : 'deck.created', 'deck', id, {
      title: saved.title,
      client: saved.client?.name,
      via: saved.createdVia,
    });
    return saved;
  }

  /** Save a brand-new deck (deck builder, duplicate). Fails if the id is taken. */
  async create(deck: Deck, actor: ActorRef, from: 'builder' | 'duplicate'): Promise<Deck> {
    if (!validId(deck.id)) throw new BadRequestException('Invalid deck id');
    await this.ensureSeed();
    if (await this.store.get(deck.id)) throw new BadRequestException(`Deck ${deck.id} already exists`);
    const saved = await this.write({
      ...deck,
      createdBy: deck.createdBy || actor.name,
      createdById: deck.createdById ?? actor.id ?? undefined,
    });
    await this.versions
      .add({
        deckId: saved.id,
        name: 'Original',
        auto: false,
        createdBy: actor.name,
        createdById: actor.id ?? undefined,
        deck: saved,
      })
      .catch((err) => this.log.warn(`Could not keep the original version of ${saved.id}: ${(err as Error).message}`));
    await this.activity.record(actor, 'deck.created', 'deck', saved.id, {
      title: saved.title,
      client: saved.client?.name,
      via: saved.createdVia,
      from,
    });
    return saved;
  }

  async duplicate(id: string, actor: ActorRef): Promise<Deck> {
    const source = await this.get(id);
    return this.create(
      {
        ...source,
        id: newDeckId(source.client.name),
        title: `${source.title} (copy)`,
        createdBy: actor.name,
        createdById: actor.id ?? undefined,
        createdVia: 'web',
      },
      actor,
      'duplicate',
    );
  }

  async remove(id: string, actor: ActorRef): Promise<{ ok: true }> {
    const deck = await this.get(id);
    await this.store.remove(id);
    await this.activity.record(actor, 'deck.deleted', 'deck', id, { title: deck.title, client: deck.client?.name });
    return { ok: true };
  }

  async reset(id: string): Promise<Deck> {
    if (id !== sampleDeck.id) throw new NotFoundException('Only the sample deck can be reset');
    return this.write(sampleDeck);
  }

  // ---------- version history ----------

  async listVersions(id: string): Promise<DeckVersion[]> {
    await this.get(id);
    return this.versions.list(id);
  }

  async getVersion(id: string, versionId: string): Promise<{ version: DeckVersion; deck: Deck }> {
    const found = await this.versions.get(id, versionId);
    if (!found) throw new NotFoundException('Version not found');
    return { version: found.version, deck: normalizeDeck(found.deck) };
  }

  /** A named snapshot of the deck as it is now ("Sent to client"). */
  async saveVersion(id: string, name: string, actor: ActorRef): Promise<DeckVersion> {
    const label =
      typeof name === 'string'
        ? name
            .replace(/[\u0000-\u001f]/g, '')
            .trim()
            .slice(0, 80)
        : '';
    if (!label) throw new BadRequestException('Give the version a name');
    const deck = await this.get(id);
    return this.versions.add({
      deckId: id,
      name: label,
      auto: false,
      createdBy: actor.name,
      createdById: actor.id ?? undefined,
      deck,
    });
  }

  /** Put a snapshot back. The current state is kept as a version first, so a restore can be undone. */
  async restoreVersion(id: string, versionId: string, actor: ActorRef, admin = true): Promise<Deck> {
    const { version, deck: snapshot } = await this.getVersion(id, versionId);
    const current = await this.get(id);
    const when = new Date(version.createdAt).toISOString().slice(0, 16).replace('T', ' ');
    await this.versions.add({
      deckId: id,
      name: `Before restoring ${version.name ? `“${version.name}”` : `autosave of ${when} UTC`}`,
      auto: false,
      createdBy: actor.name,
      createdById: actor.id ?? undefined,
      deck: current,
    });
    // Brand-locked elements stay as they are now unless an admin restores.
    const restored = admin ? snapshot : enforceAdminLocks(current, snapshot);
    const saved = await this.write({
      ...restored,
      id,
      createdBy: current.createdBy,
      createdById: current.createdById,
      research: current.research,
      brief: current.brief,
    });
    await this.activity.record(actor, 'deck.updated', 'deck', id, {
      title: saved.title,
      client: saved.client?.name,
    });
    return saved;
  }

  /** Snapshot `deck` if the newest version is older than the interval; prune old automatic ones. */
  private async autoVersion(deck: Deck, actor: ActorRef) {
    try {
      const list = await this.versions.list(deck.id);
      const newest = list[0] ? Date.parse(list[0].createdAt) : 0;
      if (Date.now() - newest < AUTO_VERSION_EVERY_MS) return;
      await this.versions.add({
        deckId: deck.id,
        name: '',
        auto: true,
        createdBy: actor.name,
        createdById: actor.id ?? undefined,
        deck,
      });
      const stale = list.filter((v) => v.auto).slice(AUTO_VERSIONS_KEPT - 1);
      await this.versions.remove(
        deck.id,
        stale.map((v) => v.id),
      );
    } catch (err) {
      // History is a safety net: never let it block saving the deck itself.
      this.log.warn(`Autosave version for ${deck.id} skipped: ${(err as Error).message}`);
    }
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
        if (node.kind === 'image') {
          let next = node;
          if (node.src.startsWith('data:')) next = { ...next, src: await this.assets.uploadDataUrl(node.src, 'decks') };
          // Pictures on a photo mockup's further screens.
          if (node.screens?.some((p) => p.src.startsWith('data:'))) {
            const screens = await Promise.all(
              node.screens.map(async (p) => (p.src.startsWith('data:') ? { ...p, src: await this.assets.uploadDataUrl(p.src, 'decks') } : p)),
            );
            next = { ...next, screens };
          }
          return next;
        }
        // A picture clipped into a shape.
        if (node.kind === 'shape' && node.image?.src.startsWith('data:')) {
          return { ...node, image: { ...node.image, src: await this.assets.uploadDataUrl(node.image.src, 'decks') } };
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
          await this.moveDataUrlsToStorage({
            ...normalizeDeck(raw),
            updatedAt: raw.updatedAt || new Date().toISOString(),
          }),
        );
        await this.activity.record(named(saved.createdBy, saved.createdById), 'deck.imported', 'deck', saved.id, {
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
