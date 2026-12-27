import { ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import type { Deck, DeckVersion } from '@pm-deck/shared';
import type { SupabaseService } from '../supabase/supabase.service';
import { DECKS_DIR } from './deck-stores';
import { storeError } from '../common/store-error';

export type NewVersion = Omit<DeckVersion, 'id' | 'createdAt' | 'slides'> & { deck: Deck };

/** Raw storage for deck snapshots; policy (when to snapshot, pruning) lives in VersionsService. */
export interface VersionStore {
  /** Newest first. */
  list(deckId: string): Promise<DeckVersion[]>;
  get(deckId: string, id: string): Promise<{ version: DeckVersion; deck: Deck } | null>;
  add(v: NewVersion): Promise<DeckVersion>;
  remove(deckId: string, ids: string[]): Promise<void>;
}

/** data/decks/versions/<deckId>/<versionId>.json — used when Supabase is not configured. */
export class FileVersionStore implements VersionStore {
  private dir(deckId: string) {
    return path.join(DECKS_DIR, 'versions', deckId);
  }

  async list(deckId: string) {
    const names = await fs.readdir(this.dir(deckId)).catch(() => [] as string[]);
    const all = await Promise.all(
      names.filter((n) => n.endsWith('.json')).map((n) => this.get(deckId, n.replace(/\.json$/, ''))),
    );
    return all
      .filter((x): x is { version: DeckVersion; deck: Deck } => x !== null)
      .map((x) => x.version)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async get(deckId: string, id: string) {
    if (!/^[a-z0-9-]+$/i.test(id)) return null;
    try {
      return JSON.parse(await fs.readFile(path.join(this.dir(deckId), `${id}.json`), 'utf8')) as {
        version: DeckVersion;
        deck: Deck;
      };
    } catch {
      return null;
    }
  }

  async add({ deck, ...meta }: NewVersion) {
    const version: DeckVersion = {
      ...meta,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      slides: deck.slides.length,
    };
    await fs.mkdir(this.dir(meta.deckId), { recursive: true });
    await fs.writeFile(path.join(this.dir(meta.deckId), `${version.id}.json`), JSON.stringify({ version, deck }));
    return version;
  }

  async remove(deckId: string, ids: string[]) {
    await Promise.all(ids.map((id) => fs.rm(path.join(this.dir(deckId), `${id}.json`), { force: true })));
  }
}

interface VersionRow {
  id: string;
  deck_id: string;
  name: string;
  auto: boolean;
  created_by: string;
  created_by_id: string | null;
  created_at: string;
  slide_count: number;
  deck?: Deck;
}

const fromRow = (r: VersionRow): DeckVersion => ({
  id: r.id,
  deckId: r.deck_id,
  name: r.name,
  auto: r.auto,
  createdBy: r.created_by,
  ...(r.created_by_id ? { createdById: r.created_by_id } : {}),
  createdAt: r.created_at,
  slides: r.slide_count,
});

export class SupabaseVersionStore implements VersionStore {
  constructor(private readonly supabase: SupabaseService) {}

  private fail(what: string, message: string): never {
    throw storeError(what, `${message}. Has \`npm run db:migrate\` been run (0005_deck_versions)?`);
  }

  async list(deckId: string) {
    const { data, error } = await this.supabase.db
      .from('deck_versions')
      .select('id, deck_id, name, auto, created_by, created_by_id, created_at, slide_count')
      .eq('deck_id', deckId)
      .order('created_at', { ascending: false });
    if (error) this.fail('load the versions', error.message || error.code || 'unknown error');
    return (data as VersionRow[]).map(fromRow);
  }

  async get(deckId: string, id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const { data, error } = await this.supabase.db
      .from('deck_versions')
      .select('*')
      .eq('deck_id', deckId)
      .eq('id', id)
      .maybeSingle();
    if (error) this.fail('open that version', error.message || error.code || 'unknown error');
    if (!data) return null;
    const row = data as VersionRow;
    return { version: fromRow(row), deck: row.deck as Deck };
  }

  async add({ deck, ...meta }: NewVersion) {
    const { data, error } = await this.supabase.db
      .from('deck_versions')
      .insert({
        deck_id: meta.deckId,
        name: meta.name,
        auto: meta.auto,
        created_by: meta.createdBy,
        created_by_id: meta.createdById ?? null,
        slide_count: deck.slides.length,
        deck,
      })
      .select('id, deck_id, name, auto, created_by, created_by_id, created_at, slide_count')
      .single();
    if (error) this.fail('save this version', error.message || error.code || 'unknown error');
    return fromRow(data as VersionRow);
  }

  async remove(deckId: string, ids: string[]) {
    if (!ids.length) return;
    const { error } = await this.supabase.db.from('deck_versions').delete().eq('deck_id', deckId).in('id', ids);
    if (error) this.fail('tidy up old versions', error.message || error.code || 'unknown error');
  }
}
