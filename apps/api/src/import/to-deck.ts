import {
  blankSlide,
  FREE_KEY,
  sampleDeck,
  sanitizeRich,
  fontById,
  type Deck,
  type DeckElement,
  type ElementBox,
  type Slide,
  type SlideType,
  type TextElement,
  type UploadedSite,
} from '@pm-deck/shared';
import type { ScreenshotService } from '../references/screenshot.service';
import { fitTexts, type FitResult, type FitText } from './fit-page';
import { fontFile, fontSheets, ourFont } from './fonts';
import { OWN } from './html-reader';
import { isDark } from './pictures';
import { VIEW, type RawItem, type RawPage, type RawText } from './raw';

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const pw = (px: number) => r3((px / VIEW.width) * 100);
const ph = (px: number) => r3((px / VIEW.height) * 100);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

type Role = 'eyebrow' | 'title' | 'subtitle' | 'body';
export function roleOf(t: RawText): Role {
  const big = t.style.size / VIEW.width;
  const n = t.value.length;
  if ((t.heading && big >= 0.02) || (big >= 0.03 && n < 160)) return 'title';
  if (big < 0.018 && n < 60 && (t.style.upper || (t.style.tracking ?? 0) > 0.08 || (t.value === t.value.toUpperCase() && /[A-Z]{3}/.test(t.value)))) return 'eyebrow';
  return big >= 0.0165 && n < 220 ? 'subtitle' : 'body';
}

/** Line breaks written into a text (plain or rich) where `lines` end. */
export function withBreaks(text: string, lines: string[], br: string): string {
  const ends: number[] = [];
  let sum = 0;
  for (const l of lines.slice(0, -1)) ends.push((sum += l.replace(/\s/g, '').length));
  let seen = 0;
  let out = '';
  const re = /<[^>]*>|&[a-z#0-9]+;|\s+|[\s\S]/giu;
  let open = false;
  for (const [tok] of text.matchAll(re)) {
    const gap = /^\s+$/.test(tok) || /^<br/i.test(tok);
    if (open && !/^<\/?(?!br)/i.test(tok)) {
      out += br;
      open = false;
      if (gap) continue;
    }
    out += tok;
    if (gap || (tok.startsWith('<') && tok.length > 1)) continue;
    seen++;
    if (ends.includes(seen)) open = true;
  }
  return out;
}

/** Our fonts in place of the file's, at the size and width where every text keeps its lines. */
export async function fitPages(shots: ScreenshotService, pages: RawPage[]): Promise<Map<RawText, FitResult>> {
  const texts = pages.flatMap((p) => p.items.filter((i): i is RawText => i.kind === 'text'));
  const fitted = new Map<RawText, FitResult>();
  const ask = texts.map((t): FitText => {
    const { id, same } = ourFont(t.style.family);
    return {
      html: (t.rich ? sanitizeRich(t.rich) : esc(t.value)).replace(/<br>/g, '\n'),
      value: t.value,
      lines: t.lines,
      ink: t.ink,
      family: fontById(id)!.family,
      size: t.style.size,
      weight: t.style.weight,
      italic: !!t.style.italic,
      upper: !!t.style.upper,
      leading: t.style.leading,
      tracking: t.style.tracking ?? 0,
      stretch: id === 'archivo' ? (t.style.stretch ?? 100) : 100,
      align: t.style.align ?? 'left',
      width: t.box.w,
      same,
      unsure: !!t.unsure,
      balance: roleOf(t) === 'title',
    };
  });
  const sheets = fontSheets(new Set(texts.map((t) => ourFont(t.style.family).id)));
  if (!sheets.length || !texts.length) return fitted;
  const html = `<!doctype html><meta charset="utf-8">${sheets.map((s) => `<link rel="stylesheet" href="${OWN}${s}">`).join('')}<body>`;
  await shots.workshop(
    'The texts',
    { own: OWN, serve: async (f) => (f ? fontFile(f) : { body: Buffer.from(html), type: 'text/html; charset=utf-8' }), viewport: VIEW, scale: 1, limit: 90_000 },
    async (context) => {
      const page = await context.newPage();
      await page.goto(OWN, { waitUntil: 'load' });
      for (let i = 0; i < ask.length; i += 120) {
        const out = await page.evaluate(fitTexts, ask.slice(i, i + 120));
        out.forEach((f, k) => fitted.set(texts[i + k], f));
      }
    },
  );
  return fitted;
}

/** What lies on a card belongs to it: they are picked and moved together. */
function groupCards(els: DeckElement[]) {
  const box = (e: DeckElement) => ({ x: 0, y: 0, w: 0, h: 0, ...(e.box as ElementBox) });
  let n = 0;
  els.forEach((card, i) => {
    const c = box(card);
    if ((card.kind !== 'shape' && card.kind !== 'image') || card.group || c.w < 6 || c.h < 8 || c.w * c.h > 4500) return;
    const on = els.filter((e, j) => {
      const b = box(e);
      return j > i && !e.group && b.x >= c.x - 0.3 && b.y >= c.y - 0.3 && b.x + b.w <= c.x + c.w + 1 && b.y + b.h <= c.y + c.h + 0.5;
    });
    if (!on.length) return;
    n++;
    for (const e of [card, ...on]) e.group = `card-${n}`;
  });
}

/** Colors that say "brand": strong ones, by how much of the deck they cover. */
function accentOf(pages: RawPage[]): string | undefined {
  const score = new Map<string, number>();
  const add = (hex: string | undefined, by: number) => {
    if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
    const l = (max + min) / 2;
    const s = max === min ? 0 : (max - min) / (l > 0.5 ? 2 - max - min : max + min);
    if (s < 0.3 || l < 0.15 || l > 0.85 || max - min < 0.18) return;
    score.set(hex.toLowerCase(), (score.get(hex.toLowerCase()) ?? 0) + by);
  };
  for (const p of pages) {
    add(p.surface, 60_000);
    for (const i of p.items) {
      if (i.kind === 'shape') add(i.fill || i.stroke, 2000 + Math.min(120_000, i.box.w * i.box.h));
      else if (i.kind === 'text') {
        add(i.style.color, 3000 + i.value.length * 40);
        for (const [, c] of i.rich?.matchAll(/color:(#[0-9a-f]{6})/gi) ?? []) add(c, 3000);
      }
    }
  }
  return [...score].sort((a, b) => b[1] - a[1])[0]?.[0];
}

export interface DeckFacts {
  title: string;
  client: string;
  industry: string;
  slides: { label: string; type: SlideType }[];
}

export async function toDeck(
  pages: RawPage[],
  fitted: Map<RawText, FitResult>,
  facts: DeckFacts,
  keep: (picture: Buffer) => Promise<string>,
  /** The imported file as stored, for the parts that go on working. */
  site?: Omit<UploadedSite, 'entry'>,
): Promise<Omit<Deck, 'id' | 'createdBy'>> {
  // The two typefaces the deck uses most, for headings and for texts: the Fonts tab changes them everywhere.
  const use = { title: new Map<string, number>(), body: new Map<string, number>() };
  for (const p of pages)
    for (const i of p.items)
      if (i.kind === 'text') {
        const m = roleOf(i) === 'title' ? use.title : use.body;
        const { id } = ourFont(i.style.family);
        m.set(id, (m.get(id) ?? 0) + Math.min(120, i.value.length));
      }
  const most = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0];
  const body = most(use.body) ?? most(use.title) ?? 'inter-tight';
  const display = most(use.title) ?? body;

  const element = async (i: RawItem): Promise<DeckElement | null> => {
    const extra = { ...(i.link ? { link: i.link } : {}) };
    const box: ElementBox = { x: pw(i.box.x), y: ph(i.box.y), w: pw(i.box.w), ...(i.rotate ? { rotate: i.rotate } : {}), ...(i.opacity !== undefined ? { opacity: i.opacity } : {}) };
    if (i.kind === 'live') {
      const poster = await keep(i.bytes);
      if (!site) return { kind: 'image', src: poster, alt: i.name, frame: 'none', box, ...extra };
      return {
        kind: 'widget',
        name: i.name,
        html: '',
        live: { site: { ...site, entry: i.entry }, view: { w: VIEW.width, h: VIEW.height }, crop: { x: r3(i.box.x), y: r3(i.box.y), w: r3(i.box.w), h: r3(i.box.h) }, poster, show: i.show, ...(i.dark ? { dark: true } : {}) },
        box: { ...box, h: ph(i.box.h) },
      };
    }
    if (i.kind === 'picture') {
      if (!i.bytes) return null;
      return { kind: 'image', src: await keep(i.bytes), alt: i.alt, frame: 'none', box, ...extra };
    }
    if (i.kind === 'shape')
      return {
        kind: 'shape',
        shape: i.shape,
        fill: i.fill,
        ...(i.stroke ? { stroke: i.stroke, strokeW: r3(((i.strokeW ?? 1) / VIEW.width) * 1280) } : {}),
        ...(i.radius ? { radius: pw(i.radius) } : {}),
        box: { ...box, h: ph(i.box.h) },
        ...extra,
      };
    if (i.kind === 'table') {
      const d = i.design;
      const row = (l: (typeof d)['head']) => ({ ...l, h: pw(l.h) });
      return {
        kind: 'table',
        rows: i.rows,
        header: i.header,
        design: { ...d, size: pw(d.size), pad: [pw(d.pad[0]), pw(d.pad[1])], head: row(d.head), rows: d.rows.map(row) },
        box: { ...box, h: ph(i.box.h) },
      };
    }
    const fit = fitted.get(i) ?? { size: i.style.size, widen: 0, breaks: false, rise: 0 };
    const { family, size: _size, leading, align, stretch, ...style } = i.style;
    const role = roleOf(i);
    const { id } = ourFont(family);
    const heading = role === 'title' || role === 'subtitle';
    const font = id === display && heading ? 'display' : id === body ? 'body' : id === display ? 'display' : id;
    const shift = align === 'center' ? fit.widen / 2 : align === 'right' ? fit.widen : 0;
    // A smaller size in the same line height, so the lines stay where they are.
    const lead = r3((leading * i.style.size) / fit.size);
    const rich = i.rich && (fit.breaks ? withBreaks(i.rich, i.lines!, '<br>') : i.rich);
    return {
      kind: 'text',
      role,
      value: fit.breaks ? withBreaks(i.value, i.lines!, '\n') : i.value,
      ...(rich ? { rich: sanitizeRich(rich) } : {}),
      style: { ...style, size: pw(fit.size), ...(fit.weight ? { weight: fit.weight } : {}), font, leading: lead, ...(stretch && id === 'archivo' ? { stretch } : {}), ...(align ? { align } : {}) },
      box: { ...box, x: pw(i.box.x - shift), w: pw(i.box.w + fit.widen), ...(i.baseline !== undefined && fit.rise ? { y: ph(i.baseline - fit.rise) } : {}) },
      ...extra,
    } satisfies TextElement;
  };

  // Every import has its own slide ids: comments, view stats and a teammate's save find a slide by its id.
  const tag = Math.random().toString(36).slice(2, 6);
  const slides: Slide[] = [];
  for (const [n, p] of pages.entries()) {
    const els: DeckElement[] = [];
    for (const i of p.items) {
      const el = await element(i);
      if (el) els.push(el);
    }
    if (!p.flat) groupCards(els);
    const fact = facts.slides[n];
    slides.push({
      ...blankSlide(),
      id: `p-${tag}-${n + 1}`,
      label: fact?.label || p.label || `Page ${n + 1}`,
      type: fact?.type ?? (n === 0 ? 'title' : 'body'),
      style: 'regular',
      accent: 'neutral',
      surface: 'custom',
      surfaceColor: p.surface.slice(0, 7),
      fixed: true,
      ...(p.backdrop ? { bg: { src: await keep(p.backdrop) } } : {}),
      ...(p.hidden ? { hidden: true } : {}),
      ...(p.notes ? { notes: p.notes } : {}),
      content: { [FREE_KEY]: els as never },
    });
  }
  const dark = pages.filter((p) => isDark(p.surface)).length >= pages.length / 2;
  const { scenes: _s, arts: _a, brandKit: _k, skin: _skin, ...theme } = structuredClone(sampleDeck.theme);
  return {
    title: facts.title,
    client: { name: facts.client, industry: facts.industry },
    createdVia: 'web',
    updatedAt: new Date().toISOString(),
    theme: {
      ...theme,
      base: dark ? 'dark' : 'light',
      defaultLayer: 'regular',
      brand: { primary: accentOf(pages) ?? theme.brand.primary },
      fonts: { display, body },
      transition: { kind: 'fade', duration: 0.5, continuous: false },
    },
    settings: structuredClone(sampleDeck.settings),
    slides,
  };
}
