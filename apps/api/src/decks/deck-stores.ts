import { ServiceUnavailableException } from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';
import { deckSummary, type Deck, type DeckSummary } from '@pm-deck/shared';
import type { SupabaseService } from '../supabase/supabase.service';
import { storeError } from '../common/store-error';

export type { DeckSummary };

/** Raw storage only: validation, migration and activity live in DecksService. */
export interface DeckStore {
  list(): Promise<DeckSummary[]>;
  /** Every template, whole (the library shows a slide of each type). */
  templates(): Promise<Deck[]>;
  /** Returns null when the deck does not exist. */
  get(id: string): Promise<Deck | null>;
  put(deck: Deck): Promise<Deck>;
  /** Only the settings: slides being saved at the same moment aren't touched, and "last edited" stays. */
  putSettings(id: string, settings: Deck['settings']): Promise<void>;
  remove(id: string): Promise<void>;
  count(): Promise<number>;
}

export const DECKS_DIR = path.resolve(process.cwd(), 'data', 'decks');

/** Milestone 1 store: one JSON file per deck. Used when Supabase is not configured. */
export class FileDeckStore implements DeckStore {
  private file(id: string) {
    return path.join(DECKS_DIR, `${id}.json`);
  }

  async list() {
    await fs.mkdir(DECKS_DIR, { recursive: true });
    const names = (await fs.readdir(DECKS_DIR)).filter((n) => n.endsWith('.json'));
    const decks = await Promise.all(names.map((n) => this.get(n.replace(/\.json$/, ''))));
    return decks.filter((d): d is Deck => d !== null).map(deckSummary);
  }

  async templates() {
    await fs.mkdir(DECKS_DIR, { recursive: true });
    const names = (await fs.readdir(DECKS_DIR)).filter((n) => n.endsWith('.json'));
    const decks = await Promise.all(names.map((n) => this.get(n.replace(/\.json$/, ''))));
    return decks.filter((d): d is Deck => !!d?.template);
  }

  async get(id: string) {
    try {
      return JSON.parse(await fs.readFile(this.file(id), 'utf8')) as Deck;
    } catch {
      return null;
    }
  }

  async put(deck: Deck) {
    await fs.mkdir(DECKS_DIR, { recursive: true });
    await fs.writeFile(this.file(deck.id), JSON.stringify(deck, null, 2));
    return deck;
  }

  async putSettings(id: string, settings: Deck['settings']) {
    const deck = await this.get(id);
    if (deck) await this.put({ ...deck, settings });
  }

  async remove(id: string) {
    await fs.rm(this.file(id), { force: true });
  }

  async count() {
    return (await this.list()).length;
  }
}

interface DeckRow {
  id: string;
  title: string;
  client: Deck['client'];
  created_by: string;
  created_by_id: string | null;
  created_via: Deck['createdVia'];
  theme: Deck['theme'];
  settings: Deck['settings'];
  slides: Deck['slides'];
  research: Deck['research'] | null;
  brief: string | null;
  template: Deck['template'] | null;
  template_id: string | null;
  updated_at: string;
}

const fromRow = (r: DeckRow): Deck => ({
  id: r.id,
  title: r.title,
  client: r.client,
  createdBy: r.created_by,
  ...(r.created_by_id ? { createdById: r.created_by_id } : {}),
  createdVia: r.created_via,
  updatedAt: r.updated_at,
  theme: r.theme,
  settings: r.settings,
  slides: r.slides,
  ...(r.research ? { research: r.research } : {}),
  ...(r.brief ? { brief: r.brief } : {}),
  ...(r.template ? { template: r.template } : {}),
  ...(r.template_id ? { templateId: r.template_id } : {}),
});

export class SupabaseDeckStore implements DeckStore {
  constructor(private readonly supabase: SupabaseService) {}

  async putSettings(id: string, settings: Deck['settings']) {
    const { error } = await this.supabase.db.from('decks').update({ settings }).eq('id', id);
    if (error) this.fail('save the deck', error.message || error.code || 'unknown error');
  }

  private fail(what: string, message: string): never {
    throw storeError(what, message);
  }

  async list() {
    // Settings and slides too: the dashboard card shows the deck's cover slide.
    const { data, error } = await this.supabase.db
      .from('decks')
      .select('id, title, client, created_by, created_by_id, created_via, updated_at, theme, settings, slides, template, template_id')
      .order('updated_at', { ascending: false });
    if (error) this.fail('load the decks', error.message || error.code || 'unknown error');
    return (data as DeckRow[]).map((r) => deckSummary(fromRow({ ...r, research: null, brief: null })));
  }

  async templates() {
    const { data, error } = await this.supabase.db.from('decks').select('*').not('template', 'is', null);
    if (error) this.fail('load the templates', error.message || error.code || 'unknown error');
    return (data as DeckRow[]).map(fromRow);
  }

  async get(id: string) {
    const { data, error } = await this.supabase.db.from('decks').select('*').eq('id', id).maybeSingle();
    if (error) this.fail('open the deck', error.message || error.code || 'unknown error');
    return data ? fromRow(data as DeckRow) : null;
  }

  async put(deck: Deck) {
    const { data, error } = await this.supabase.db
      .from('decks')
      .upsert({
        id: deck.id,
        title: deck.title,
        client: deck.client,
        created_by: deck.createdBy,
        created_by_id: deck.createdById ?? null,
        created_via: deck.createdVia,
        theme: deck.theme,
        settings: deck.settings,
        slides: deck.slides,
        research: deck.research ?? null,
        brief: deck.brief ?? null,
        template: deck.template ?? null,
        template_id: deck.templateId ?? null,
        updated_at: deck.updatedAt,
      })
      .select('*')
      .single();
    if (error) this.fail('save the deck', error.message || error.code || 'unknown error');
    return fromRow(data as DeckRow);
  }

  async remove(id: string) {
    const { error } = await this.supabase.db.from('decks').delete().eq('id', id);
    if (error) this.fail('delete the deck', error.message || error.code || 'unknown error');
  }

  async count() {
    const { count, error } = await this.supabase.db.from('decks').select('id', { count: 'exact', head: true });
    if (error) this.fail('load the decks', error.message || error.code || 'unknown error');
    return count ?? 0;
  }
}
