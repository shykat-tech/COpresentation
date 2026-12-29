import { FREE_KEY, type Content, type ContentNode, type Deck, type DeckElement, type Slide, type TableElement, type TextElement } from './deck';
import { walkElements } from './edit';
import { fitPage, type PageFonts } from './page-fit';
import { luminance, setAt } from './utils';
import { isHexColor, isPriceKey, mapWidgetData, readWidgetData, writeWidgetData } from './widget-data';

/**
 * Template pages drawn to exact places (`Slide.fixed`): their words as a numbered list Claude can rewrite without
 * touching the design (deck builder), another client's names taken out, and the page switched between light and dark.
 */

// ---------- Words ----------

/** One piece of text on a page; the same words in several places are one entry (and change together). */
export interface PageWord {
  i: number;
  /** What it is: title, body, table cell, demo… */
  role: string;
  text: string;
  /** Longest text that still fits its place. */
  max: number;
  /** A text broken into lines on purpose: how many, and the longest one that fits. */
  lines?: { count: number; max: number };
}

const letters = (s: string) => /\p{L}/u.test(s);
const TOKEN_ONLY = /^[\s·×&]*(\{\w+\}[\s·×&]*)+$/;
const isWord = (s: string) => letters(s) && !TOKEN_ONLY.test(s) && !isHexColor(s);

/** A money amount in a table: 109,900 / ৳ 22,200 / 1.2m. */
const MONEY_HEAD = /cost|price|amount|fee|per man-?day|monthly|yearly|annual|bdt|usd|৳|\$/i;
const isAmount = (s: string) => /^[^\p{L}]*\d[\d,.\s]*[^\p{L}]*$/u.test(s.trim()) && s.trim() !== '';
const moneyCols = (t: TableElement) => {
  const [head = []] = t.rows;
  return new Set(head.flatMap((h, c) => (MONEY_HEAD.test(h) && t.rows.slice(1).some((r) => isAmount(r[c] ?? '')) ? [c] : [])));
};

/** Table with prices already filled in by a person. */
export function hasPrices(slide: Pick<Slide, 'content'>): boolean {
  let found = false;
  walkElements(slide.content, (el) => {
    if (el.kind === 'table') {
      const cols = moneyCols(el);
      if (el.rows.slice(1).some((r) => r.some((c, i) => cols.has(i) && isAmount(c)))) found = true;
    } else if (el.kind === 'widget') {
      const data = readWidgetData(el.html);
      if (data) mapWidgetData(data, (v, k) => ((typeof v === 'number' && v > 0 && isPriceKey(k) && (found = true)), v));
    }
  });
  return found;
}

const longest = (s: string) => Math.max(...s.split('\n').map((l) => l.length));

/** How much longer than the template's words a text may be before it stops fitting its place. */
const room = (el: TextElement | null, text: string) => {
  const big = (el?.style?.size ?? 0) >= 3.5;
  return Math.round(text.length * (big ? 1.1 : 1.2)) + (big ? 2 : 6);
};

/** Calls `fn` with every text that can be rewritten, and puts its answer in place. `id`: the same words are one text; numbers in a table aren't. */
function mapWords(content: Content, fn: (text: string, role: string, el: TextElement | null, id: string) => string): Content {
  let out = content;
  walkElements(content, (el, path) => {
    if (el.hidden || el.lock) return;
    let next: DeckElement = el;
    if (el.kind === 'text') {
      if (!isWord(el.value)) return;
      const value = fn(el.value, el.role, el, el.value);
      if (value !== el.value) next = withWords(el, value);
    } else if (el.kind === 'button') next = { ...el, label: isWord(el.label) ? fn(el.label, 'button', null, el.label) || el.label : el.label };
    else if (el.kind === 'shape' && el.text?.value && isWord(el.text.value))
      next = { ...el, text: withWords(el.text, fn(el.text.value, 'label', el.text, el.text.value)) };
    else if (el.kind === 'table') {
      const money = moneyCols(el);
      const cell = (c: string, r: number, i: number) => {
        if (isWord(c)) return fn(c, 'table cell', null, c);
        // Working days, counts…: each its own; prices are never up for writing.
        return !money.has(i) && isAmount(c) ? fn(c, `number: ${el.rows[0]?.[i] ?? ''} of “${el.rows[r][0] ?? ''}”`, null, `${path}.${r}.${i}`) : c;
      };
      next = { ...el, rows: el.rows.map((row, r) => row.map((c, i) => cell(c, r, i))) };
    }
    else if (el.kind === 'widget' && el.html) {
      const data = readWidgetData(el.html);
      if (!data) return;
      const mapped = mapWidgetData(data, (v) => (typeof v === 'string' && isWord(v) ? fn(v, 'demo', null, v) || v : v));
      next = { ...el, html: writeWidgetData(el.html, mapped as typeof data) };
    } else return;
    if (next !== el) out = setAt(out, path, next as ContentNode) as Content;
  });
  return out;
}

/** A text with other words; none = switched off. (`fitPage` then checks that they fit their place.) */
function withWords(el: TextElement, value: string): TextElement {
  const { rich: _rich, ...rest } = el;
  return value.trim() ? { ...rest, value } : { ...rest, hidden: true };
}

/** The page's words for Claude. */
export function pageWords(slide: Pick<Slide, 'content'>): PageWord[] {
  const seen = new Map<string, PageWord>();
  mapWords(slide.content, (text, role, el, id) => {
    if (!seen.has(id)) seen.set(id, { i: seen.size, role, text, max: room(el, text), ...(text.includes('\n') ? { lines: { count: text.split('\n').length, max: Math.round(longest(text) * 1.08) + 1 } } : {}) });
    return text;
  });
  return [...seen.values()];
}

/** The page with new words by number (`pageWords` of the same page). A number left out keeps its text. */
export function withPageWords<S extends Slide>(slide: S, words: { i: number; text: string }[], client = '', fonts?: PageFonts): S {
  const next = new Map(words.map((w) => [w.i, clean(w.text)]));
  // The same numbering as pageWords: ids in the order they are first met.
  const ids = new Map<string, number>();
  const written = {
    ...slide,
    content: mapWords(slide.content, (text, _role, _el, id) => {
      if (!ids.has(id)) ids.set(id, ids.size);
      return next.get(ids.get(id)!) ?? text;
    }),
  };
  return fitPage(slide, written, { before: client, after: client }, fonts);
}

/**
 * Two pages of a template that say the same things (investment options 1 and 2) are written apart: wherever the
 * template has the same words on both, `slide` takes them from `twin`. `*Tpl` = the pages before they were written.
 */
export function sameWords<S extends Slide>(twinTpl: Slide, twin: Slide, slideTpl: Slide, slide: S): S {
  const all = (s: Slide) => {
    const out: string[] = [];
    mapWords(s.content, (text) => (out.push(text), text));
    return out;
  };
  const [from, to, mine, now] = [all(twinTpl), all(twin), all(slideTpl), all(slide)];
  if (from.length !== to.length || mine.length !== now.length) return slide; // a text was left out: they can't be paired
  const said = new Map(from.map((t, i) => [t, to[i]]));
  let n = 0;
  return { ...slide, content: mapWords(slide.content, (text) => said.get(mine[n++]) ?? text) };
}
const clean = (s: string) => String(s ?? '').replace(/\*\*|__/g, '').trim().slice(0, 1200);

/** The page without anyone's prices: money columns of tables become "—", prices in demos 0. */
export function blankPrices<S extends Pick<Slide, 'content'>>(slide: S): S {
  let content = slide.content;
  walkElements(slide.content, (el, path) => {
    if (el.kind === 'table') {
      const cols = moneyCols(el);
      if (!cols.size) return;
      const rows = el.rows.map((r, n) => (n ? r.map((c, i) => (cols.has(i) && isAmount(c) ? '—' : c)) : r));
      content = setAt(content, path, { ...el, rows }) as Content;
    } else if (el.kind === 'widget' && el.html) {
      const data = readWidgetData(el.html);
      if (!data) return;
      const next = mapWidgetData(data, (v, k) => (typeof v === 'number' && isPriceKey(k) ? 0 : v)) as typeof data;
      content = setAt(content, path, { ...el, html: writeWidgetData(el.html, next) }) as Content;
    }
  });
  return { ...slide, content };
}

/** Words replaced in table cells and in the data of interactive elements (texts: `replaceInDeck`). */
export function replaceInData<S extends Pick<Slide, 'content'>>(slide: S, find: string, replacement: string): S {
  let content = slide.content;
  walkElements(slide.content, (el, path) => {
    if (el.lock || !find) return;
    if (el.kind === 'table') {
      if (!el.rows.some((r) => r.some((c) => c.includes(find)))) return;
      content = setAt(content, path, { ...el, rows: el.rows.map((r) => r.map((c) => c.split(find).join(replacement))) }) as Content;
    } else if (el.kind === 'widget' && el.html) {
      const data = readWidgetData(el.html);
      if (!data || !JSON.stringify(data).includes(JSON.stringify(find).slice(1, -1))) return;
      const next = mapWidgetData(data, (v) => (typeof v === 'string' ? (isHexColor(v) ? v : (v as string).split(find).join(replacement)) : v)) as typeof data;
      content = setAt(content, path, { ...el, html: writeWidgetData(el.html, next) }) as Content;
    }
  });
  return content === slide.content ? slide : { ...slide, content };
}

/** Other ways a template's client is named on its pages. */
const ALIASES: Record<string, string[]> = { 'Doreen Group': ['Doreen'] };

/** The page with the template's client's names swapped for this deck's client (words, demos, notes). */
export function renameClient(slide: Slide, from: string, to: Deck['client'], fonts?: PageFonts): Slide {
  const names = [from, ...(ALIASES[from] ?? [])].filter((n) => n.trim().length > 2 && n !== to.name);
  if (!names.length) return slide;
  const site = to.website?.replace(/^https?:\/\/(www\.)?|\/.*$/g, '') || 'the current domain';
  const swap = (s: string) =>
    names.reduce((t, n) => {
      const e = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return t
        .replace(new RegExp(`(?<![\\w.])${e.replace(/\s+/g, '')}\\.(com|net|org|co)\\b`, 'gi'), () => site)
        .replace(new RegExp(`(?<!\\p{L})${e}(?!\\p{L})`, 'gu'), () => to.name);
    }, s);
  const renamed: Slide = {
    ...slide,
    ...(slide.notes ? { notes: swap(slide.notes) } : {}),
    content: mapWords(slide.content, (t) => swap(t)),
  };
  return fitPage(slide, renamed, { before: from, after: to.name }, fonts);
}

// ---------- Light / dark ----------

/** A near-gray color at the other end of the scale (white ↔ black); real colors stay. */
export function flipNeutral(hex: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
  if (hi - lo > 34) return hex;
  // Mirrored with a slight pull toward contrast: middle grays would otherwise stay as faint as they are.
  return `#${[r, g, b].map((v) => Math.round(255 - (hi + lo - v)).toString(16).padStart(2, '0')).join('')}`;
}

const flipLook = <T extends object>(o: T | undefined, keys: string[]): T | undefined => {
  if (!o) return o;
  const out = { ...o } as Record<string, unknown>;
  for (const k of keys) if (typeof out[k] === 'string') out[k] = flipNeutral(out[k] as string);
  return out as T;
};

/**
 * A fixed page's own colors turned to the other tone (its page goes from dark to light or back): texts, shapes, table
 * rules and COdesign's mark follow, colors with a hue stay, interactive parts are drawn inverted.
 */
export function flipPage(slide: Slide): Slide {
  const list = slide.content[FREE_KEY];
  if (!Array.isArray(list)) return slide;
  // Texts on a picture card (its picture keeps its tone) stay as they are.
  const onPicture = new Set((list as DeckElement[]).flatMap((el) => (el.kind === 'image' && el.group && (el.box?.h ?? 0) > 15 ? [el.group] : [])));
  const flip = (el: DeckElement): DeckElement => {
    switch (el.kind) {
      case 'text':
        return { ...el, style: flipLook(el.style, ['color', 'highlight', 'outlineColor']) };
      case 'shape':
        return { ...flipLook(el, ['fill', 'stroke'])!, ...(el.text ? { text: { ...el.text, style: flipLook(el.text.style, ['color']) } } : {}) };
      case 'table': {
        const d = el.design;
        if (!d) return el;
        const row = (r: NonNullable<typeof d.head>) => flipLook(r, ['fill', 'color'])!;
        return { ...el, design: { ...flipLook(d, ['border', 'line'])!, ...(d.head ? { head: row(d.head) } : {}), ...(d.rows ? { rows: d.rows.map(row) } : {}), ...(d.foot ? { foot: d.foot.map(row) } : {}) } };
      }
      case 'widget':
        return el.preset ? el : { ...el, invert: !el.invert || undefined };
      case 'image': {
        const src = el.src.replace(/mark-(white|black)\.svg$/, (_m, c: string) => `mark-${c === 'white' ? 'black' : 'white'}.svg`);
        return src === el.src ? el : { ...el, src };
      }
      default:
        return el;
    }
  };
  return { ...slide, content: { ...slide.content, [FREE_KEY]: (list as DeckElement[]).map((el) => (el.group && onPicture.has(el.group) ? el : flip(el))) as unknown as ContentNode } };
}

/** The tone a fixed page's texts are made for: light texts = a dark page. Null when it has none. */
export function pageInk(slide: Pick<Slide, 'content'>): 'dark' | 'light' | null {
  let light = 0;
  let dark = 0;
  walkElements(slide.content, (el, path) => {
    if (el.kind !== 'text' || !path.startsWith(FREE_KEY) || !isHexColor(el.style?.color) || el.style!.color!.length !== 7) return;
    if (luminance(el.style!.color!) > 0.2) light += el.value.length;
    else dark += el.value.length;
  });
  return !light && !dark ? null : light >= dark ? 'dark' : 'light';
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * A slide with a change to its settings. Ordinary slides take their text colors from the page; a fixed page
 * (`Slide.fixed`) has its own, so a new page color switches off the picture over it and, when the page goes from dark to
 * light (or back), turns the page's grays with it. Switching the picture on again brings back the tone it had.
 * `toneOf` = the tone of the page a slide shows.
 */
export function patchSlide(slide: Slide, patch: Partial<Slide>, toneOf: (s: Slide) => 'dark' | 'light'): Slide {
  let next: Slide = { ...slide, ...patch };
  if (!slide.fixed) return next;
  const recolored = ('surface' in patch && patch.surface !== slide.surface) || ('surfaceColor' in patch && patch.surfaceColor !== slide.surfaceColor);
  const picture = 'bg' in patch && !same(patch.bg, slide.bg);
  if (!recolored && !picture) return next;
  const ink = pageInk(slide);
  if (recolored && !('bg' in patch) && slide.bg?.src && !slide.bg.hidden) next = { ...next, bg: { ...slide.bg, hidden: true, tone: ink ?? undefined } };
  const shown = next.bg?.src && !next.bg.hidden ? next.bg : null;
  // Under a picture the page color says nothing: a picture switched on again has the tone it left with.
  const tone = shown ? shown.tone : toneOf(next);
  return ink && tone && ink !== tone ? flipPage(next) : next;
}
