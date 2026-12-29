import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import {
  applyDeckPlan,
  blankSlide,
  cleanDeckPlan,
  cleanPreset,
  deckOutline,
  deckStage,
  fitPage,
  fitWidgetData,
  FONTS,
  FREE_KEY,
  getAt,
  isElement,
  luminance,
  patchSlide,
  planIsEmpty,
  readWidgetData,
  refContent,
  replaceDeck,
  setAt,
  visibleSlides,
  walkElements,
  WIDGET_HTML_MAX,
  workInsertIndex,
  workSlides,
  writeWidgetData,
  type BuildJob,
  type Content,
  type ContentNode,
  type Deck,
  type DeckElement,
  type Slide,
  type UserProfile,
} from '@pm-deck/shared';
import type { ActorRef } from '../common/actor';
import { DecksService } from '../decks/decks.service';
import { ImportService } from '../import/import.service';
import { JobsService } from '../jobs/jobs.module';
import { ReferencesService } from '../references/references.service';
import { SupabaseService } from '../supabase/supabase.service';
import { WorksService } from '../works/works.module';
import { apiUrl, webUrl } from './urls';

/** An agent at work: the person it acts for and its own name. */
export interface Who {
  user: UserProfile;
  actor: ActorRef;
  admin: boolean;
  connectionId: string;
}

export const whoIs = (user: UserProfile, agent: string, connectionId: string): Who => ({
  user,
  actor: { id: user.id === 'local' ? null : user.id, name: (user.name || user.email || 'Someone').slice(0, 80), agent },
  admin: user.role === 'admin',
  connectionId,
});

/** Changes by one agent this close together share the version kept before the first of them. */
const VERSION_EVERY_MS = 30 * 60 * 1000;
const UPLOAD_MS = 15 * 60 * 1000;
const newId = (base: string) => `${base.replace(/-a[0-9a-z]{5}$/, '')}-a${Math.random().toString(36).slice(2, 7).padEnd(5, '0')}`;

interface Upload {
  who: Who;
  name: string;
  deckId?: string;
  until: number;
}

export interface SlideEdit {
  texts?: { path: string; text: string }[];
  data?: { path: string; data: Record<string, unknown> }[];
  notes?: string;
  label?: string;
}

/** What connected agents do with decks: always through the same services as the app, one change at a time per deck. */
@Injectable()
export class AgentService {
  private readonly log = new Logger('Agents');
  private readonly busy = new Map<string, Promise<unknown>>();
  private readonly kept = new Map<string, number>();
  private readonly uploads = new Map<string, Upload>();

  constructor(
    private readonly decks: DecksService,
    private readonly imports: ImportService,
    private readonly jobs: JobsService,
    private readonly refs: ReferencesService,
    private readonly works: WorksService,
    private readonly supabase: SupabaseService,
  ) {}

  deckUrl = (id: string) => `${webUrl()}/decks/${id}`;

  // ---------- reading ----------

  async list(who: Who, f: { query?: string; stage?: string; mine?: boolean; limit?: number }) {
    const q = f.query?.trim().toLowerCase();
    const all = (await this.decks.list()).filter(
      (d) =>
        (!q || `${d.title} ${d.client.name} ${d.client.industry} ${d.createdBy}`.toLowerCase().includes(q)) &&
        (!f.stage || deckStage(d) === f.stage) &&
        (!f.mine || d.createdById === who.actor.id),
    );
    return {
      found: all.length,
      decks: all.slice(0, f.limit ?? 25).map((d) => ({
        id: d.id,
        title: d.title,
        client: d.client.name,
        ...(d.client.industry ? { industry: d.client.industry } : {}),
        stage: deckStage(d),
        slides: d.slideCount,
        by: d.createdBy,
        updated: d.updatedAt,
        link: this.deckUrl(d.id),
      })),
    };
  }

  async overview(id: string) {
    const deck = await this.decks.get(id);
    const shown = new Set(visibleSlides(deck).map((s) => s.id));
    const font = (f?: string) => FONTS.find((x) => x.id === f)?.label;
    return {
      id: deck.id,
      title: deck.title,
      client: deck.client,
      ...(deck.template ? { template: true } : { stage: deckStage(deck) }),
      by: deck.createdBy,
      updated: deck.updatedAt,
      link: this.deckUrl(deck.id),
      look: {
        pages: deck.theme.base,
        brandColor: deck.theme.brand.primary,
        headings: font(deck.theme.fonts?.display) ?? 'template font',
        text: font(deck.theme.fonts?.body) ?? 'template font',
      },
      ...(deck.brief ? { brief: deck.brief.slice(0, 3000) } : {}),
      ...(deck.research?.summary ? { research: deck.research.summary } : {}),
      slides: deckOutline(deck).map(({ hidden: _h, ...s }) => ({ ...s, ...(shown.has(s.id) ? {} : { hidden: true }) })),
    };
  }

  async slide(id: string, slideId: string) {
    const deck = await this.decks.get(id);
    const s = this.find(deck, slideId);
    const texts: Record<string, unknown>[] = [];
    const tables: Record<string, unknown>[] = [];
    const interactive: Record<string, unknown>[] = [];
    const pictures: Record<string, unknown>[] = [];
    walkElements(s.content, (el, path) => {
      if (el.hidden) return;
      const lock = el.lock ? { locked: true } : {};
      if (el.kind === 'text') texts.push({ path, role: el.role, text: el.value, ...lock });
      else if (el.kind === 'button') texts.push({ path, role: 'button', text: el.label, ...lock });
      else if (el.kind === 'shape' && el.text?.value) texts.push({ path, role: 'label', text: el.text.value, ...lock });
      else if (el.kind === 'table') tables.push({ path, rows: el.rows, ...lock });
      else if (el.kind === 'widget') {
        const data = el.preset?.data ?? readWidgetData(el.html);
        interactive.push({ path, name: el.name || 'Interactive', ...(data ? { data } : {}), ...lock });
      } else if (el.kind === 'image' && (el.src || el.alt)) pictures.push({ path, shows: el.alt || 'picture' });
    });
    return {
      id: s.id,
      label: s.label,
      block: s.fixed ? 'page' : s.block,
      ...(s.hidden ? { hidden: true } : {}),
      page: s.surface === 'custom' ? s.surfaceColor : s.surface,
      style: s.style,
      notes: s.notes ?? '',
      texts,
      ...(tables.length ? { tables } : {}),
      ...(interactive.length ? { interactive } : {}),
      ...(pictures.length ? { pictures } : {}),
      link: this.deckUrl(id),
    };
  }

  private find(deck: Deck, slideId: string): Slide {
    const s = deck.slides.find((x) => x.id === slideId);
    if (!s) throw new NotFoundException('That slide isn’t in this deck. Call get_deck for the slide ids.');
    return s;
  }

  // ---------- changing ----------

  /** One change at a time per deck, on the deck as it is now, with a version to go back to; open editors take it over. */
  async change(id: string, who: Who, fn: (deck: Deck) => Deck | Promise<Deck>, version?: string): Promise<Deck> {
    const run = async () => {
      const deck = await this.decks.get(id);
      if (deck.template) throw new BadRequestException('This is a template: agents only change decks. Make a deck from it with create_deck.');
      const next = await fn(deck);
      if (next === deck) return deck;
      const key = `${who.connectionId} ${id}`;
      if (version || Date.now() - (this.kept.get(key) ?? 0) > VERSION_EVERY_MS) {
        await this.decks.saveVersion(id, (version ?? `Before ${who.actor.agent}’s changes`).slice(0, 80), who.actor);
        if (this.kept.size > 2000) this.kept.clear();
        this.kept.set(key, Date.now());
      }
      const saved = await this.decks.save(id, next, who.actor, who.admin);
      void this.announce(id, who);
      return saved;
    };
    const turn = (this.busy.get(id) ?? Promise.resolve()).then(run, run);
    const settled = turn.catch(() => undefined);
    this.busy.set(id, settled);
    void settled.then(() => this.busy.get(id) === settled && this.busy.delete(id));
    return turn;
  }

  /** Tells editors that have the deck open (useDeckLive), so they pull this change instead of saving over it. */
  private async announce(id: string, who: Who) {
    if (!this.supabase.configured) return;
    const db = this.supabase.db;
    const channel = db.channel(`deck:${id}`);
    try {
      await channel.httpSend('saved', { by: `${who.actor.name} (${who.actor.agent})`, session: 'agent' }, { timeout: 5000 });
    } catch (err) {
      this.log.warn(`Could not announce a change of ${id}: ${(err as Error).message}`);
    } finally {
      void db.removeChannel(channel);
    }
  }

  async editSlide(id: string, slideId: string, edit: SlideEdit, who: Who) {
    const skipped: string[] = [];
    await this.change(id, who, (deck) => {
      const slide = this.find(deck, slideId);
      let content = slide.content;
      const put = (path: string, el: DeckElement) => (content = setAt(content, path, el as ContentNode) as Content);
      const open = (path: string): DeckElement | null => {
        const el = getAt(content, path);
        if (!isElement(el)) return skipped.push(`${path}: no such element`), null;
        if (el.lock && !(el.lock === 'admin' && who.admin)) return skipped.push(`${path}: locked`), null;
        return el;
      };
      for (const { path, text } of edit.texts ?? []) {
        const cell = /^(.+)\.rows\.(\d+)\.(\d+)$/.exec(path);
        const at = cell ? cell[1] : path;
        const el = open(at);
        if (!el) continue;
        const words = text.replace(/\r/g, '').slice(0, 4000);
        // No words = the text is off, as in the editor; words again = back on.
        const shown = { hidden: words.trim() ? undefined : true };
        if (cell && el.kind === 'table') {
          const [r, c] = [Number(cell[2]), Number(cell[3])];
          if (el.rows[r]?.[c] === undefined) skipped.push(`${path}: no such cell`);
          else put(at, { ...el, rows: el.rows.map((row, i) => (i === r ? row.map((v, j) => (j === c ? words : v)) : row)) });
        } else if (el.kind === 'text') {
          const { rich: _rich, ...rest } = el;
          put(at, { ...rest, value: words, ...shown });
        } else if (el.kind === 'button') put(at, { ...el, label: words, ...shown });
        else if (el.kind === 'shape' && el.text) {
          const { rich: _rich, ...rest } = el.text;
          put(at, { ...el, text: { ...rest, value: words } });
        } else skipped.push(`${path}: holds no text`);
      }
      for (const { path, data } of edit.data ?? []) {
        const el = open(path);
        if (!el) continue;
        const now = el.kind === 'widget' && !el.preset ? readWidgetData(el.html) : null;
        const preset = el.kind === 'widget' && el.preset ? cleanPreset({ kind: el.preset.kind, data }) : undefined;
        if (el.kind === 'widget' && preset) put(path, { ...el, preset });
        else if (el.kind === 'widget' && now) {
          const html = writeWidgetData(el.html, fitWidgetData(now, data) as typeof now);
          if (html.length > WIDGET_HTML_MAX) skipped.push(`${path}: too much data`);
          else put(path, { ...el, html });
        } else skipped.push(`${path}: has no data to change`);
      }
      let next: Slide = { ...slide, content };
      if (edit.notes !== undefined) next.notes = edit.notes.slice(0, 5000) || undefined;
      if (edit.label?.trim()) next.label = edit.label.trim().slice(0, 60);
      if (content === slide.content && next.notes === slide.notes && next.label === slide.label) {
        if (skipped.length) throw new BadRequestException(`Nothing was changed. ${skipped.join('; ')}. Call get_slide for the paths.`);
        return deck;
      }
      next = fitPage(slide, next, { before: deck.client.name, after: deck.client.name }, deck.theme.fonts);
      return { ...deck, slides: deck.slides.map((s) => (s.id === slideId ? next : s)) };
    });
    return { done: true, ...(skipped.length ? { skipped } : {}), link: this.deckUrl(id) };
  }

  async editDeck(id: string, raw: Record<string, unknown> & { title?: string }, who: Who) {
    let added: { id: string; label: string }[] = [];
    await this.change(id, who, (deck) => {
      const add = (Array.isArray(raw.add) ? raw.add : []).map((a: object) => ({ ...a, instruction: 'new' }));
      const plan = cleanDeckPlan({ ...raw, add, slides: [], restyle: '', note: '' }, deck.slides.map((s) => s.id));
      const title = raw.title?.trim().slice(0, 160);
      if (planIsEmpty(plan) && (!title || title === deck.title))
        throw new BadRequestException('Nothing to change: check the slide ids (get_deck) and the values.');
      const out = applyDeckPlan(deck, plan, { patch: (d, s, p) => patchSlide(s, p, (x) => pageTone(d, x)), newId: (s) => newId(s.id) });
      added = out.added.map((a) => ({ id: a.id, label: out.deck.slides.find((s) => s.id === a.id)!.label }));
      return { ...out.deck, ...(title ? { title } : {}) };
    });
    return {
      done: true,
      ...(added.length ? { newSlides: added, next: 'New slides still hold the words of the slide they copy: read each with get_slide and write its own with edit_slide.' } : {}),
      link: this.deckUrl(id),
    };
  }

  async addInteractive(id: string, input: { html: string; name: string; slide?: string; after?: string; title?: string; box?: { x: number; y: number; w: number; h: number } }, who: Who) {
    if (!/<[a-z!]/i.test(input.html)) throw new BadRequestException('html must be a whole HTML document.');
    if (input.html.length > WIDGET_HTML_MAX) throw new BadRequestException(`The HTML is too long: at most ${WIDGET_HTML_MAX / 1024} KB.`);
    let slideId = input.slide ?? '';
    await this.change(id, who, (deck) => {
      const titled = !input.slide && input.title?.trim();
      const box = input.box ?? { x: 7, y: titled ? 30 : 9, w: 86, h: titled ? 60 : 82 };
      const widget: DeckElement = { kind: 'widget', html: input.html, name: input.name.trim().slice(0, 60) || 'Interactive', box };
      if (input.slide) {
        const slide = this.find(deck, input.slide);
        const free = Array.isArray(slide.content[FREE_KEY]) ? (slide.content[FREE_KEY] as ContentNode[]) : [];
        const next = { ...slide, content: { ...slide.content, [FREE_KEY]: [...free, widget as ContentNode] } };
        return { ...deck, slides: deck.slides.map((s) => (s.id === slide.id ? next : s)) };
      }
      const title = titled ? [{ kind: 'text', role: 'title', value: titled.slice(0, 160), box: { x: 7, y: 10, w: 80 } } as ContentNode] : [];
      const slide: Slide = { ...blankSlide(), label: (titled || input.name).slice(0, 60), content: { [FREE_KEY]: [...title, widget as ContentNode] } };
      slideId = slide.id;
      const at = input.after ? deck.slides.indexOf(this.find(deck, input.after)) + 1 : deck.slides.length;
      return { ...deck, slides: [...deck.slides.slice(0, at), slide, ...deck.slides.slice(at)] };
    });
    return { done: true, slide: slideId, link: this.deckUrl(id) };
  }

  /** Past work as case study slides, reference sites on the deck's references slide. */
  async addFromLibrary(id: string, input: { works?: string[]; references?: string[] }, who: Who) {
    const [works, refs] = await Promise.all([
      Promise.all((input.works ?? []).map((w) => this.works.get(w))),
      Promise.all((input.references ?? []).map((r) => this.refs.get(r))),
    ]);
    if (!works.length && !refs.length) throw new BadRequestException('Pick works or references: search_library gives their ids.');
    const notes: string[] = [];
    await this.change(id, who, (deck) => {
      let slides = deck.slides;
      for (const w of works) {
        if (slides.some((s) => s.workId === w.id)) {
          notes.push(`${w.name} was in the deck already`);
          slides = slides.map((s) => (s.workId === w.id ? { ...s, hidden: false } : s));
          continue;
        }
        const at = workInsertIndex(slides);
        slides = [...slides.slice(0, at), ...workSlides(w), ...slides.slice(at)];
      }
      for (const r of refs) {
        const fits = slides.filter((s) => s.block === 'references' && Array.isArray(s.content.refs));
        const slide = fits.find((s) => s.service === r.service && !s.hidden) ?? fits.find((s) => !s.hidden) ?? fits[0];
        if (!slide) {
          notes.push(`${r.siteName}: this deck has no references slide`);
          continue;
        }
        const list = slide.content.refs as Content[];
        if (list.some((x) => (x.refId as unknown) === r.id)) {
          notes.push(`${r.siteName} was on the slide already`);
          continue;
        }
        const primary = list.filter((x) => (x.tier as unknown) === 'primary').length;
        const next = { ...slide, hidden: false, content: { ...slide.content, refs: [...list, refContent(r, primary < 3 ? 'primary' : 'secondary')] } };
        slides = slides.map((s) => (s.id === slide.id ? next : s));
      }
      return slides === deck.slides ? deck : { ...deck, slides };
    });
    return { done: true, ...(notes.length ? { notes } : {}), link: this.deckUrl(id) };
  }

  async restore(id: string, versionId: string, who: Who) {
    const deck = await this.decks.get(id);
    if (deck.template) throw new BadRequestException('This is a template: agents only change decks.');
    await this.decks.restoreVersion(id, versionId, who.actor, who.admin);
    void this.announce(id, who);
    return { done: true, note: 'The deck as it was is kept as a version too.', link: this.deckUrl(id) };
  }

  // ---------- decks made elsewhere ----------

  /** A finished deck (.html, .zip, .pdf) becomes a new deck, or takes an existing one's place. */
  async bringIn(bytes: Buffer, name: string, who: Who, deckId?: string, own: { title?: string; client?: string } = {}): Promise<BuildJob> {
    if (deckId && (await this.decks.get(deckId)).template) throw new BadRequestException('This is a template: agents only change decks.');
    return this.imports.start(bytes, name, who.actor, async (deck) => {
      if (deckId) {
        await this.change(deckId, who, (now) => replaceDeck(now, deck), `Before replacing it with ${name}`);
        return deckId;
      }
      const title = own.title?.trim().slice(0, 160);
      const client = own.client?.trim().slice(0, 120);
      const saved = await this.decks.create(
        { ...deck, ...(title ? { title } : {}), ...(client ? { client: { ...deck.client, name: client } } : {}) },
        who.actor,
        'import',
      );
      return saved.id;
    });
  }

  /** An address that takes one file, once, within a quarter of an hour. */
  uploadLink(who: Who, name: string, deckId?: string) {
    const now = Date.now();
    for (const [k, u] of this.uploads) if (u.until < now) this.uploads.delete(k);
    const token = randomBytes(24).toString('base64url');
    this.uploads.set(token, { who, name: name.replace(/[^\w .()-]/g, '_').slice(0, 120) || 'deck.html', deckId, until: now + UPLOAD_MS });
    const url = `${apiUrl()}/mcp/upload/${token}`;
    return { url, command: `curl -sS --data-binary "@<path to the file>" "${url}"`, goodFor: '15 minutes, one file of at most 28 MB', then: 'The answer holds a job id: call check_progress with it.' };
  }

  async upload(token: string, bytes: unknown): Promise<{ job: string }> {
    const u = this.uploads.get(token);
    if (!u || u.until < Date.now()) throw new NotFoundException('This upload address was used or has expired. Ask for a new one with get_upload_link.');
    if (!Buffer.isBuffer(bytes) || !bytes.length) throw new BadRequestException('The file is empty. Send it as the request’s body.');
    this.uploads.delete(token);
    return { job: (await this.bringIn(bytes, u.name, u.who, u.deckId)).id };
  }

  // ---------- long work ----------

  /** How a job stands; waits a little when nothing is new yet, so agents don't have to ask all the time. */
  async progress(id: string, waitMs = 25_000) {
    const mark = (j: BuildJob) => `${j.status} ${j.steps.map((s) => s.status).join()}`;
    const job = this.jobs.get(id);
    const [before, until] = [mark(job), Date.now() + waitMs];
    while (job.status === 'running' && mark(job) === before && Date.now() < until) await new Promise((r) => setTimeout(r, 500));
    const now = job.steps.filter((s) => s.status === 'running').map((s) => s.label);
    return {
      status: job.status,
      done: `${job.steps.filter((s) => s.status === 'done' || s.status === 'skipped').length} of ${job.steps.length} steps`,
      ...(now.length ? { now } : {}),
      ...(job.error ? { error: job.error } : {}),
      ...(job.steps.some((s) => s.status === 'failed') ? { failed: job.steps.filter((s) => s.status === 'failed').map((s) => `${s.label}${s.detail ? `: ${s.detail}` : ''}`) } : {}),
      ...(job.notes?.length ? { notes: job.notes } : {}),
      ...(job.status === 'done' && job.research ? { research: job.research } : {}),
      ...(job.status === 'done' && job.deckId ? { deck: job.deckId, link: this.deckUrl(job.deckId) } : {}),
      ...(job.status === 'running' ? { next: 'Call check_progress again.' } : {}),
    };
  }
}

/** The tone of the page a slide shows (the web app's `slideTheme`). */
function pageTone(deck: Deck, s: Slide): 'dark' | 'light' {
  const surface = !s.surface || s.surface === 'deck' ? deck.theme.base : s.surface;
  if (surface === 'dark' || surface === 'light') return surface;
  const color = surface === 'custom' ? (s.surfaceColor ?? deck.theme.brand.primary) : deck.theme.brand.primary;
  return luminance(color) < 0.36 ? 'dark' : 'light';
}
