import { BadRequestException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { createHash } from 'crypto';
import sharp from 'sharp';
import { normalizeDeck, type BuildJob, type Deck } from '@pm-deck/shared';
import { AiService } from '../ai/ai.service';
import { AssetsService } from '../assets/assets.module';
import type { ActorRef } from '../common/actor';
import { DecksService, newDeckId } from '../decks/decks.service';
import { JobsService } from '../jobs/jobs.module';
import { ScreenshotService } from '../references/screenshot.service';
import { SitesService, typeOf, unzipFiles } from '../sites/sites.service';
import { readFacts, titleOf } from './facts';
import { ourFont } from './fonts';
import { MAX_PAGES, readHtml } from './html-reader';
import { withRuntime } from './live-page';
import { readPdf } from './pdf-reader';
import { flatColor, meanColor, pack } from './pictures';
import { VIEW, type Progress, type RawPage } from './raw';
import { fitPages, toDeck } from './to-deck';

type Source = { kind: 'html'; entry: string; files: Map<string, Uint8Array> } | { kind: 'pdf'; bytes: Buffer } | { kind: 'picture'; bytes: Buffer; name: string };

type Save = boolean | ((deck: Deck) => Promise<string>);

/** More pages of a zipped website than this aren't one presentation any more. */
const MAX_HTML_FILES = 12;

const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;
const isHtml = (b: Buffer) => /<!doctype html|<html|<head|<body|<section|<div/i.test(b.subarray(0, 4000).toString('utf8'));
const isPdf = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, Math.min(1024, b.length)).includes('%PDF-');

/** Decks made elsewhere (HTML, PDF, or a zip of either, or of pictures) become decks of ours, page for page. */
@Injectable()
export class ImportService {

  constructor(
    private readonly shots: ScreenshotService,
    private readonly ai: AiService,
    private readonly assets: AssetsService,
    private readonly decks: DecksService,
    private readonly jobs: JobsService,
    private readonly sites: SitesService,
  ) {}

  /**
   * `save` off: the deck is only read; it comes back on the job (`job.deck`) for the editor to take. A function puts it
   * somewhere itself and answers with that deck's id.
   */
  start(bytes: Buffer, name: string, actor: ActorRef, save: Save = true): BuildJob {
    const own = ownDeck(bytes);
    if (own) return this.takeBack(own, name, actor, save);
    const sources = this.sourcesOf(bytes, name);
    const steps = [
      { key: 'read', label: 'Read the pages' },
      { key: 'fit', label: 'Make every text editable' },
      { key: 'facts', label: 'Work out what each slide is about' },
      { key: 'save', label: save ? 'Save the deck' : 'Put the new deck together' },
    ];
    return this.jobs.start('import', steps, async (job) => {
      const step = (key: string) => job.steps.find((s) => s.key === key)!;
      const pages = await this.jobs.step(job, 'read', async () => {
        const out = await this.read(sources, name, (done, total) => {
          step('read').detail = total > 1 ? `Page ${Math.min(done + 1, total)} of ${total}` : undefined;
        });
        step('read').detail = out.length === 1 ? '1 page' : `${out.length} pages`;
        return out;
      });
      const fitted = await this.jobs.step(job, 'fit', () => fitPages(this.shots, pages));
      const { facts, byAi } = await this.jobs.step(job, 'facts', () => readFacts(this.ai, pages, name));
      if (!byAi) step('facts').detail = 'From the headings: Claude wasn’t available';
      await this.jobs.step(job, 'save', async () => {
        // The same background on many slides is one file.
        const kept = new Map<string, Promise<string>>();
        const keep = (picture: Buffer) => {
          const key = createHash('sha1').update(picture).digest('hex');
          if (!kept.has(key)) kept.set(key, this.assets.uploadBytes(picture, 'image/webp'));
          return kept.get(key)!;
        };
        const deck = await toDeck(pages, fitted, facts, keep, await this.storeFile(sources, pages, name));
        await this.finish(job, { ...deck, id: newDeckId(facts.client), createdBy: actor.name }, actor, save);
      });
      job.notes = notesOn(pages, sources.some((s) => s.kind === 'pdf'));
    });
  }

  /** Its working parts run in the file itself: it is stored once, whole, with the script that shows one part. */
  private async storeFile(sources: Source[], pages: RawPage[], name: string) {
    const source = sources.find((s) => s.kind === 'html');
    if (source?.kind !== 'html' || !pages.some((p) => p.items.some((i) => i.kind === 'live'))) return undefined;
    const files = new Map([...source.files].map(([f, b]) => [f, /\.html?$/i.test(f) ? Buffer.from(withRuntime(Buffer.from(b).toString('utf8'))) : b] as const));
    return { id: (await this.sites.store(files)).id, name };
  }

  private async finish(job: BuildJob, deck: Deck, actor: ActorRef, save: Save) {
    if (typeof save === 'function') job.deckId = await save(normalizeDeck(deck));
    else if (save) job.deckId = (await this.decks.create(deck, actor, 'import')).id;
    else job.deck = normalizeDeck(deck);
  }

  /** What is in the file, in the order it is shown. */
  private sourcesOf(bytes: Buffer, name: string): Source[] {
    if (isPdf(bytes)) return [{ kind: 'pdf', bytes }];
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
      if (/\.pdf$/i.test(name)) throw new BadRequestException('That file isn’t a PDF inside, or it is damaged. Save it again and try once more.');
      if (isHtml(bytes)) return [{ kind: 'html', entry: 'index.html', files: new Map([['index.html', bytes]]) }];
      throw new BadRequestException('Import a .html, .zip or .pdf file.');
    }
    if (/\.(pptx?|key|odp|docx?)$/i.test(name)) throw new BadRequestException('Save it as a PDF first, then import the PDF.');
    const files = unzipFiles(bytes);
    const list = [...files.keys()];
    if (files.has('[Content_Types].xml')) throw new BadRequestException('That’s an Office file. Save it as a PDF first, then import the PDF.');
    const html = list.filter((f) => /\.html?$/i.test(f)).sort((a, b) => a.split('/').length - b.split('/').length || Number(/(^|\/)index\.html?$/i.test(b)) - Number(/(^|\/)index\.html?$/i.test(a)) || byName(a, b));
    if (html.length) {
      const depth = html[0].split('/').length;
      return html.filter((f) => f.split('/').length === depth).slice(0, MAX_HTML_FILES).map((entry) => ({ kind: 'html', entry, files }));
    }
    const pdf = list.filter((f) => /\.pdf$/i.test(f)).sort(byName);
    if (pdf.length) return pdf.map((f) => ({ kind: 'pdf', bytes: Buffer.from(files.get(f)!) }));
    const pictures = list.filter((f) => /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(f)).sort(byName);
    if (pictures.length) return pictures.map((f) => ({ kind: 'picture', bytes: Buffer.from(files.get(f)!), name: f }));
    throw new BadRequestException('We found no HTML page, PDF or picture in that zip.');
  }

  private async read(sources: Source[], name: string, progress: Progress): Promise<RawPage[]> {
    const pages: RawPage[] = [];
    for (const [n, s] of sources.entries()) {
      if (pages.length >= MAX_PAGES) break;
      const from = pages.length;
      const more: Progress = (done, total) => progress(from + done, from + total);
      if (s.kind === 'pdf') pages.push(...(await readPdf(this.shots, s.bytes, MAX_PAGES - from, more)));
      else if (s.kind === 'html') {
        const serve = async (file: string) => {
          const hit = s.files.get(file) ?? s.files.get(file ? `${file.replace(/\/$/, '')}/index.html` : 'index.html');
          return hit ? { body: Buffer.from(hit.buffer, hit.byteOffset, hit.length), type: typeOf(s.files.has(file) ? file : 'index.html') } : null;
        };
        const got = await readHtml(this.shots, name, s.entry, serve, more).catch((err) => {
          // One bad page of a website doesn't lose the others.
          if (sources.length === 1 || !(err instanceof UnprocessableEntityException)) throw err;
          return { pages: [], deck: false };
        });
        pages.push(...got.pages);
        // The first page is the whole presentation: what lies beside it are its parts.
        if (n === 0 && got.deck) break;
      } else {
        more(0, sources.length - n);
        const page = await picturePage(s.bytes, s.name);
        if (page) pages.push(page);
      }
    }
    if (!pages.length) throw new UnprocessableEntityException('We found nothing to import in that file. Its pages came out empty.');
    return pages.slice(0, MAX_PAGES);
  }

  /** A deck downloaded from here ("Download for client"): it carries itself, so it comes back whole. */
  private takeBack(own: Deck, name: string, actor: ActorRef, save: Save): BuildJob {
    return this.jobs.start('import', [{ key: 'save', label: 'Bring the deck back' }], async (job) => {
      await this.jobs.step(job, 'save', async () => {
        const kept = new Map<string, Promise<string>>();
        const walk = async (node: unknown): Promise<void> => {
          if (!node || typeof node !== 'object') return;
          for (const [k, v] of Object.entries(node)) {
            if (typeof v === 'string' && /^data:(image|video)\//.test(v)) {
              if (!kept.has(v)) kept.set(v, this.assets.uploadDataUrl(v, 'decks').catch(() => v));
              (node as Record<string, unknown>)[k] = await kept.get(v)!;
            } else await walk(v);
          }
        };
        if (this.assets.stores) await walk(own);
        const deck = normalizeDeck({
          ...own,
          // Read only: its own id tells the editor whether the file is the open deck itself.
          id: save ? newDeckId(own.client.name) : own.id,
          title: own.title || titleOf(name),
          createdBy: actor.name,
          createdById: actor.id ?? undefined,
          createdVia: 'web',
          updatedAt: new Date().toISOString(),
        });
        await this.finish(job, deck, actor, save);
      });
      job.notes = ['This deck was downloaded from COpresentation, so it came back with everything in it. Speaker notes and hidden slides were never part of the file.'];
    });
  }
}

/** The deck inside our own "Download for client" file. */
function ownDeck(bytes: Buffer): Deck | null {
  const at = bytes.indexOf('<script type="application/json" id="deck-data">');
  if (at < 0) return null;
  const from = bytes.indexOf('>', at) + 1;
  const to = bytes.indexOf('</script>', from);
  try {
    const d = JSON.parse(bytes.subarray(from, to).toString('utf8')) as Deck;
    if (!Array.isArray(d?.slides) || !d.slides.length || !d.theme?.brand || !d.settings || typeof d.client?.name !== 'string') return null;
    if (d.slides.some((s) => typeof s?.id !== 'string' || typeof s.block !== 'string' || !s.content || typeof s.content !== 'object')) return null;
    const { template: _t, templateId: _i, createdById: _c, research: _r, brief: _b, ...deck } = d;
    return deck;
  } catch {
    return null;
  }
}

/** A picture as a slide: from edge to edge when it has the shape of one, else whole in the middle. */
async function picturePage(bytes: Buffer, name: string): Promise<RawPage | null> {
  try {
    const png = await sharp(bytes, { density: 144 }).rotate().resize({ width: 2560, height: 2560, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
    const { width = 0, height = 0 } = await sharp(png).metadata();
    const packed = await pack(png);
    if (!packed || !width || !height) return null;
    const label = titleOf(name.split('/').pop()!.replace(/\.\w+$/, '')).slice(0, 40);
    if (Math.abs(width / height - VIEW.width / VIEW.height) < 0.08) return { surface: await meanColor(png), backdrop: packed, items: [], label, flat: true };
    const edge = await sharp(png).extract({ left: 0, top: 0, width, height: Math.max(1, Math.round(height * 0.01)) }).png().toBuffer();
    const k = Math.min(VIEW.width / width, VIEW.height / height);
    const [w, h] = [width * k, height * k];
    return { surface: (await flatColor(edge)) ?? '#ffffff', items: [{ kind: 'picture', alt: label, bytes: packed, box: { x: (VIEW.width - w) / 2, y: (VIEW.height - h) / 2, w, h } }], label, flat: true };
  } catch {
    return null;
  }
}

/** Slides with pictures but no words of their own (what every page repeats, like a footer, doesn't count). */
function wordless(pages: RawPage[]): number {
  const plain = (t: string) => t.replace(/[\d\s]+/g, ' ').trim().toLowerCase();
  const words = pages.map((p) => new Set(p.items.flatMap((i) => (i.kind === 'text' ? [plain(i.value)] : i.kind === 'table' ? ['table'] : []))));
  const often = new Map<string, number>();
  for (const w of words) for (const t of w) often.set(t, (often.get(t) ?? 0) + 1);
  const repeated = (t: string) => !t || (t !== 'table' && often.get(t)! > 2 && often.get(t)! > pages.length * 0.3);
  return pages.filter((p, i) => !p.items.some((x) => x.kind === 'live') && (p.backdrop || p.items.some((x) => x.kind === 'picture')) && [...words[i]].every(repeated)).length;
}

/** What the PM should know: what is different from the file. */
function notesOn(pages: RawPage[], pdf: boolean): string[] {
  const out: string[] = [];
  const count = (n: number) => (n === 1 ? '1 slide' : `${n} slides`);
  const flat = pages.filter((p) => p.flat && p.items.some((i) => i.kind === 'text')).length;
  const live = pages.filter((p) => p.live).length;
  const fonts = new Set(pages.flatMap((p) => p.items.flatMap((i) => (i.kind === 'text' && !ourFont(i.style.family).same ? [i.style.family.split(',')[0].replace(/['"]/g, '').trim()] : []))));
  const mute = wordless(pages);
  const working = pages.filter((p) => p.items.some((i) => i.kind === 'live')).length;
  if (pages.length >= MAX_PAGES) out.push(`An import stops at ${MAX_PAGES} slides. If the file has more, split it and import the rest as a second deck.`);
  if (mute) out.push(`${mute === pages.length && mute > 1 ? 'The slides have no' : mute === 1 ? '1 slide has no' : `${mute} slides have no`} text you can edit. Words you see there are part of a picture in the file.${pdf ? ' If you have the deck as HTML, import that instead.' : ''}`);
  if (flat) out.push(`${count(flat)}: the artwork came in as one picture behind the texts, because its parts couldn’t be told apart.`);
  if (working) out.push(`${count(working)} ${working === 1 ? 'has' : 'have'} parts that work like in the file. They run when you present; double-click one in the editor to try it.`);
  if (live) out.push(`${count(live)} had moving or clickable parts we couldn’t bring over. They came in as still pictures.`);
  const named = [...fonts].filter((f) => f && !/^(system-ui|sans-serif|serif|-apple-system|ui-)/i.test(f)).slice(0, 4);
  const hidden = pages.filter((p) => p.hidden).length;
  if (hidden) out.push(`${count(hidden)} the file itself never shows ${hidden === 1 ? 'is' : 'are'} in the deck too, switched off.`);
  if (named.length) out.push(`We don’t have ${named.join(', ')}, so those texts use the closest font we have.`);
  return out;
}
