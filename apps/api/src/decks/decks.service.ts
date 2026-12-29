import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';
import {
  canEditTemplate,
  ContentNode,
  Deck,
  DeckVersion,
  enforceAdminLocks,
  isDeckStage,
  isElement,
  normalizeDeck,
  sampleDeck,
  templateSummary,
  type TemplateInfo,
  type TemplateSummary,
} from '@pm-deck/shared';
import { SupabaseService } from '../supabase/supabase.service';
import { AssetsService } from '../assets/assets.module';
import { ActivityService } from '../activity/activity.module';
import { LogosService } from '../logos/logos.module';
import { named, type ActorRef } from '../common/actor';
import { DECKS_DIR, DeckStore, DeckSummary, FileDeckStore, SupabaseDeckStore } from './deck-stores';
import { FileVersionStore, SupabaseVersionStore, VersionStore } from './version-stores';

/** Autosave snapshots: at most one per this interval while editing, and the newest this many are kept. */
const AUTO_VERSION_EVERY_MS = 10 * 60_000;
const AUTO_VERSIONS_KEPT = 40;

/** `deck` with the stage of `from` (none = back to draft): the stage is the server's record. */
const withStage = (deck: Deck, from?: Deck | null): Deck => {
  const { stage: _sent, ...settings } = deck.settings;
  const stage = from?.settings.stage;
  return { ...deck, settings: { ...settings, ...(stage ? { stage } : {}) } };
};

const validId = (id: string) => /^[a-z0-9-]+$/i.test(id);

import { HOUSE_TEMPLATE_ID, SEED_TEMPLATE_IDS, SEED_TEMPLATES } from './template-seeds';
import { storeError } from '../common/store-error';
export { HOUSE_TEMPLATE_ID };

/** Starter templates first, in their own order. */
const starterRank = (id: string) => {
  const i = SEED_TEMPLATE_IDS.indexOf(id);
  return i < 0 ? SEED_TEMPLATE_IDS.length : i;
};

const cleanLine = (v: unknown, max: number) =>
  typeof v === 'string'
    ? v
        .replace(/[\u0000-\u001f]/g, ' ')
        .trim()
        .slice(0, max)
    : '';

/** A template's details as a client may send them: the description only (official is the server's). */
function cleanTemplateInfo(raw: unknown, official: boolean | undefined, seed?: number, removed?: boolean): TemplateInfo {
  const description = cleanLine((raw as TemplateInfo | undefined)?.description, 200);
  return { ...(official ? { official: true } : {}), ...(description ? { description } : {}), ...(seed ? { seed } : {}), ...(removed ? { removed } : {}) };
}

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
    private readonly logos: LogosService,
  ) {
    this.store = supabase.configured ? new SupabaseDeckStore(supabase) : new FileDeckStore();
    this.versions = supabase.configured ? new SupabaseVersionStore(supabase) : new FileVersionStore();
    this.log.log(`Deck store: ${supabase.configured ? 'Supabase' : 'JSON files (data/decks)'}`);
  }

  /** Client decks (templates have their own list). */
  async list(): Promise<DeckSummary[]> {
    await this.ensureSeed();
    const decks = (await this.store.list()).filter((d) => !d.template);
    return decks.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(id: string): Promise<Deck> {
    if (!validId(id)) throw new BadRequestException('That deck link isn’t right. Open the deck from the Decks page.');
    await this.ensureSeed();
    const deck = await this.store.get(id);
    if (!deck) throw new NotFoundException('This deck doesn’t exist any more. It may have been deleted.');
    // Linked logos show the library's current pictures (editor, share links, exports alike).
    return this.logos.refresh(normalizeDeck(deck));
  }

  /** `admin`: the person saving is an admin (only admins change brand-locked elements). */
  async save(id: string, deck: Deck, actor: ActorRef, admin = true): Promise<Deck> {
    if (!validId(id)) throw new BadRequestException('That deck link isn’t right. Open the deck from the Decks page.');
    if (!deck || deck.id !== id || !Array.isArray(deck.slides)) {
      throw new BadRequestException('This deck couldn’t be saved. Reload the page and try again.');
    }
    await this.ensureSeed();
    const before = await this.store.get(id);
    const existed = before !== null;
    // A deck becomes a template only through POST /templates; a template's official mark is set by admins only.
    if (before?.template) this.assertTemplateEditor(before, actor, admin);
    const { template: _sent, ...rest } = deck;
    const body: Deck = before?.template ? { ...rest, template: cleanTemplateInfo(deck.template, before.template.official, before.template.seed, before.template.removed) } : rest;
    // Keep the state from before this burst of edits, so "go back to before I changed that" always works.
    if (before) await this.autoVersion(before, actor);
    // Who created it is the server's record, never the client's: keep it from before (or this person, if new).
    const createdById = before ? before.createdById : (actor.id ?? undefined);
    const checked = admin ? body : enforceAdminLocks(before, body);
    const saved = await this.write(withStage({ ...checked, createdById }, before));
    if (saved.template) return saved; // templates stay out of the activity feed
    await this.activity.record(actor, existed ? 'deck.updated' : 'deck.created', 'deck', id, {
      title: saved.title,
      client: saved.client?.name,
      via: saved.createdVia,
    });
    return saved;
  }

  /** Save a brand-new deck (deck builder, duplicate). Fails if the id is taken. */
  async create(deck: Deck, actor: ActorRef, from: 'builder' | 'duplicate' | 'import'): Promise<Deck> {
    if (!validId(deck.id)) throw new BadRequestException('That deck link isn’t right. Open the deck from the Decks page.');
    await this.ensureSeed();
    if (await this.store.get(deck.id)) throw new BadRequestException(`Deck ${deck.id} already exists`);
    const { template: _template, ...plain } = deck;
    const saved = await this.write(
      withStage({
        ...plain,
        ...(actor.agent ? { createdVia: 'mcp' as const } : {}),
        createdBy: deck.createdBy || actor.name,
        createdById: deck.createdById ?? actor.id ?? undefined,
      }),
    );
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

  /** Where the pitch stands: draft, sent, won or lost. */
  async setStage(id: string, stage: unknown): Promise<{ stage: string }> {
    if (!isDeckStage(stage)) throw new BadRequestException('Pick Draft, Sent, Won or Lost.');
    const deck = await this.get(id);
    if (deck.template) throw new BadRequestException('A template isn’t sent to anyone, so it has no stage.');
    const { stage: _old, ...settings } = deck.settings;
    await this.store.putSettings(id, stage === 'draft' ? settings : { ...settings, stage });
    return { stage };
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

  async remove(id: string, actor: ActorRef, admin = true): Promise<{ ok: true }> {
    const deck = await this.get(id);
    if (deck.template) this.assertTemplateEditor(deck, actor, admin);
    // A starter template only leaves the lists: deleted, it would be seeded again, and decks start from the house one.
    if (deck.template && SEED_TEMPLATE_IDS.includes(id)) {
      await this.write({ ...deck, template: { ...deck.template, removed: true } });
      return { ok: true };
    }
    await this.store.remove(id);
    if (deck.template) return { ok: true };
    await this.activity.record(actor, 'deck.deleted', 'deck', id, { title: deck.title, client: deck.client?.name });
    return { ok: true };
  }

  async reset(id: string): Promise<Deck> {
    if (id !== sampleDeck.id) throw new NotFoundException('Only the sample deck can be reset');
    return this.write(sampleDeck);
  }

  // ---------- templates ----------

  private assertTemplateEditor(tpl: Deck, actor: ActorRef, admin: boolean) {
    if (canEditTemplate(tpl, { id: actor.id, admin })) return;
    throw new ForbiddenException(
      tpl.template?.official ? 'Only an admin can change a COdesign template' : 'Only its creator or an admin can change this template',
    );
  }

  private templateSeeded: Promise<void> | null = null;

  /** The house template (the sample deck's design) when there is no template yet. */
  /**
   * The starter templates (template-seeds.ts): each one written the first time the library is opened without it, and
   * written again when the seed is newer than the stored copy (the stored one is kept as a named version first).
   */
  private ensureTemplateSeed(): Promise<void> {
    this.templateSeeded ??= (async () => {
      await this.ensureSeed();
      for (const seed of SEED_TEMPLATES) {
        const stored = await this.store.get(seed.id);
        if (stored && (stored.template?.seed ?? 0) >= seed.version) continue;
        if (stored)
          await this.versions
            .add({ deckId: stored.id, name: 'Before the starter template update', auto: false, createdBy: 'COdesign', deck: stored })
            .catch((err) => this.log.warn(`Could not keep ${stored.id} before its update: ${(err as Error).message}`));
        const fresh = seed.build();
        await this.write({ ...fresh, template: { ...fresh.template, seed: seed.version, ...(stored?.template?.removed ? { removed: true } : {}) } });
        this.log.log(`${stored ? 'Updated' : 'Seeded'} the template ${seed.id} (seed ${seed.version})`);
      }
    })().catch((err) => {
      this.templateSeeded = null;
      throw err;
    });
    return this.templateSeeded;
  }

  /** `removed`: the starter templates an admin took off the list, instead of the ones in use. */
  async listTemplates(removed = false): Promise<TemplateSummary[]> {
    await this.ensureTemplateSeed();
    const list = (await this.store.templates()).filter((t) => !!t.template?.removed === removed);
    // Starter templates, then other official ones, then the newest.
    return list
      .map((t) => templateSummary(normalizeDeck(t)))
      .sort(
        (a, b) =>
          starterRank(a.id) - starterRank(b.id) ||
          Number(!!b.template?.official) - Number(!!a.template?.official) ||
          b.updatedAt.localeCompare(a.updatedAt),
      );
  }

  /**
   * A new template (a draft of the person making it): a copy of a template, or of a deck ("Save as template"; its
   * research, brief and review state stay behind). No `from` = a copy of the house template.
   */
  /** `transform`: changes the copy before it is saved (an AI-built template's design). */
  async createTemplate(
    input: { from?: unknown; title?: unknown; description?: unknown },
    actor: ActorRef,
    transform?: (d: Deck) => Deck,
  ): Promise<Deck> {
    await this.ensureTemplateSeed();
    const fromId = typeof input?.from === 'string' && input.from ? input.from : HOUSE_TEMPLATE_ID;
    const source = await this.get(fromId);
    const title = cleanLine(input?.title, 80) || (source.template ? `${source.title} (copy)` : `${source.title} template`);
    const { research: _r, brief: _b, templateId: _t, ...rest } = structuredClone(source);
    const { review: _review, stage: _stage, ...settings } = rest.settings;
    const tpl: Deck = {
      ...rest,
      settings,
      id: `tpl-${newDeckId(title)}`.slice(0, 60),
      title,
      createdBy: actor.name,
      createdById: actor.id ?? undefined,
      createdVia: 'web',
      template: cleanTemplateInfo({ description: input?.description ?? source.template?.description }, false),
    };
    const saved = await this.write(transform ? transform(tpl) : tpl);
    await this.versions
      .add({ deckId: saved.id, name: 'Original', auto: false, createdBy: actor.name, createdById: actor.id ?? undefined, deck: saved })
      .catch((err) => this.log.warn(`Could not keep the original version of ${saved.id}: ${(err as Error).message}`));
    return saved;
  }

  /** Mark a template as a COdesign one (everyone's, admins edit it) or take the mark off. Admins only (controller). */
  async setTemplateOfficial(id: string, official: boolean): Promise<Deck> {
    const tpl = await this.get(id);
    if (!tpl.template) throw new BadRequestException('Not a template');
    if (!official && SEED_TEMPLATE_IDS.includes(tpl.id)) throw new BadRequestException('COdesign’s starter templates stay COdesign templates');
    return this.write({ ...tpl, template: cleanTemplateInfo(tpl.template, official, tpl.template.seed, tpl.template.removed) });
  }

  /** Bring a removed starter template back. Admins only (controller). */
  async restoreTemplate(id: string): Promise<{ ok: true }> {
    const tpl = await this.get(id);
    if (!tpl.template?.removed) throw new BadRequestException('This template isn’t removed');
    const { removed: _removed, ...template } = tpl.template;
    await this.write({ ...tpl, template });
    return { ok: true };
  }

  /** A template, whole (builder, Switch template). */
  async getTemplate(id: string): Promise<Deck> {
    await this.ensureTemplateSeed();
    const tpl = await this.get(id);
    if (!tpl.template) throw new NotFoundException('Template not found');
    return tpl;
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
    if (current.template) this.assertTemplateEditor(current, actor, admin);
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
      ...withStage(restored, current),
      id,
      createdBy: current.createdBy,
      createdById: current.createdById,
      research: current.research,
      brief: current.brief,
      template: current.template,
    });
    if (saved.template) return saved;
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
        throw storeError('load the decks', `import of ${name} failed: ${(err as Error).message}. Has \`npm run db:migrate\` been run?`);
      }
    }
    if (!imported) await this.store.put(await this.moveDataUrlsToStorage(sampleDeck));
    this.log.log(`Seeded Supabase with ${imported || 'the sample'} deck${imported === 1 ? '' : 's'}`);
  }
}
