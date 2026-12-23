import {
  blankPrices,
  Deck,
  DeckElement,
  fontById,
  FREE_KEY,
  hasPrices,
  pageInk,
  pageWords,
  ReferenceItem,
  RELATIONSHIP_PRESETS,
  renameClient,
  sameWords,
  skinById,
  Slide,
  WidgetLook,
  withPageWords,
  type BuilderInput,
} from '@pm-deck/shared';
import type { AiService } from '../ai/ai.service';

/**
 * Decks made from a page template (Graphite, Line): its finished pages, with the words of the pages marked "write"
 * rewritten for the client. The design never changes: Claude gets a page's words as a numbered list and answers with the
 * same list. Interactive demos about another client's product keep their design with new words, are built anew, or go.
 */

const free = (s: Slide) => (Array.isArray(s.content[FREE_KEY]) ? (s.content[FREE_KEY] as unknown as DeckElement[]) : []);
const withFree = (s: Slide, list: DeckElement[]): Slide => ({ ...s, content: { ...s.content, [FREE_KEY]: list as unknown as Slide['content'][string] } });

/** Claude writes this page (a page without a role is written too: a PM's own template says nothing yet). */
export const isWritten = (s: Slide) => !!s.fixed && (s.fill?.mode ?? 'write') === 'write';
/** Written pages of a deck that a new draft may rewrite: shown, and without prices a person filled in. */
export const isRewritable = (s: Slide) => isWritten(s) && !s.hidden && !hasPrices(s);

/** The template's pages as the start of a client's deck: its look, this client, nobody's prices. */
export function pageDeck(tpl: Deck, base: Deck, input: BuilderInput): Deck {
  return {
    ...base,
    theme: { ...structuredClone(tpl.theme), brand: { ...tpl.theme.brand, primary: input.brandColor ?? tpl.theme.brand.primary } },
    settings: { relationship: input.relationship, ...RELATIONSHIP_PRESETS[input.relationship], services: input.services },
    templateId: tpl.id,
    slides: tpl.slides.map((s) => {
      const own = renameClient(structuredClone(s), tpl.client.name, input.client, tpl.theme.fonts);
      // COdesign's own pages (rate card) keep their numbers; anything written for a client starts without prices.
      return isWritten(s) ? withoutOldLinks(blankPrices(own)) : own;
    }),
  };
}

/** Links on written pages lead to another client's site or demo. */
const withoutOldLinks = (s: Slide): Slide =>
  withFree(
    s,
    free(s).map((el) => {
      if (!el.link || el.link.startsWith('#') || /^(mailto|tel):|\bco\.design\b/.test(el.link)) return el;
      const { link: _link, ...rest } = el;
      return rest as DeckElement;
    }),
  );

// ---------- demos ----------

export interface DemoPlan {
  action: 'adapt' | 'rebuild' | 'skip';
  brief: string;
}
/** A build takes about a minute each; four pages are written side by side. */
const MAX_REBUILDS = 8;

const demoOf = (s: Slide) => free(s).findIndex((el) => el.kind === 'widget' && !el.hidden && !!el.html);
export const hasDemo = (s: Slide) => demoOf(s) >= 0;

/** For each written page with an interactive part: whether new words are enough for this client. */
export async function planDemos(ai: AiService, pages: Slide[], context: string): Promise<Map<string, DemoPlan>> {
  const list = pages.filter(hasDemo);
  if (!list.length) return new Map();
  const out = await ai.json<{ demos: { id: string; action: DemoPlan['action']; brief: string }[] }>({
    system: `You plan the interactive demos of a pitch deck by COdesign, a digital agency. The deck starts as a finished deck for ANOTHER client;
each page below has an interactive part made for that client's product (drawings, choices, steps). Decide for each what it takes for the
new client:
- "adapt": the same interaction and drawings fit once its words are changed (steps, plans and prices, timelines, checklists, generic choices).
- "rebuild": the idea of the page fits, but it shows something of the other client's world (rooms, furniture, their product). It is built
  anew: "brief" says exactly what the new interactive part shows and does for this client, with its content (names of steps, options,
  labels), in 3–6 sentences. Make it a small, clever demonstration of the client's own product or service.
- "skip": the page's idea has nothing to do with this client: the whole page is hidden. Rare: most ideas can be turned into the client's world.
At most ${MAX_REBUILDS} rebuilds. The page keeps its own title and text beside the interactive part, so a brief never asks for a title or an intro.
Every demo shows something different. "brief" is "" unless rebuilding. Don't invent facts, numbers or prices.`,
    content: `${context}\n\n## Pages with an interactive part\n${JSON.stringify(
      list.map((s) => {
        const el = free(s)[demoOf(s)];
        return {
          id: s.id,
          page: s.label,
          about: s.fill?.guide,
          interactivePart: el.kind === 'widget' ? el.name : '',
          words: pageWords(withFree(s, [el]))
            .map((w) => w.text)
            .join(' | ')
            .slice(0, 900),
        };
      }),
      null,
      1,
    )}`,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['demos'],
      properties: {
        demos: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['id', 'action', 'brief'],
            properties: { id: { type: 'string' }, action: { type: 'string', enum: ['adapt', 'rebuild', 'skip'] }, brief: { type: 'string' } },
          },
        },
      },
    },
    effort: 'medium',
    maxTokens: 6000,
  });
  const plan = new Map<string, DemoPlan>();
  let rebuilds = 0;
  for (const d of out.demos ?? []) {
    if (!list.some((s) => s.id === d.id)) continue;
    const brief = String(d.brief ?? '').trim();
    const rebuild = d.action === 'rebuild' && !!brief && rebuilds < MAX_REBUILDS;
    if (rebuild) rebuilds++;
    // Another client's world beyond the limit: the page goes, rather than showing the wrong drawings.
    plan.set(d.id, { action: rebuild ? 'rebuild' : d.action === 'adapt' ? 'adapt' : 'skip', brief });
  }
  return plan;
}

/** The page's colors and fonts for an interactive part built on the server. */
function lookOf(deck: Deck, s: Slide): WidgetLook {
  const skin = skinById(deck.theme.skin);
  const mode = s.surface === 'deck' ? deck.theme.base : s.surface;
  const tone = pageInk(s) ?? (mode === 'light' ? 'light' : 'dark');
  const own = skin?.[tone] ?? (tone === 'dark' ? { bg: '#0a0a0b', fg: '#f2f2f3', card: '#16161a', accent: '#d4d4d8' } : { bg: '#ffffff', fg: '#111113', card: '#f4f4f5', accent: '#27272a' });
  return {
    ...own,
    ...(s.surface === 'custom' && s.surfaceColor ? { bg: s.surfaceColor } : mode === 'brand' ? { bg: deck.theme.brand.primary } : {}),
    brand: deck.theme.brand.primary,
    tone,
    display: fontById(deck.theme.fonts?.display ?? 'poppins')?.family ?? "'Poppins', system-ui, sans-serif",
    body: fontById(deck.theme.fonts?.body ?? 'inter-tight')?.family ?? "'Inter Tight Variable', system-ui, sans-serif",
  };
}

/**
 * The largest empty rectangle around the page's texts inside the demo's box (% of the slide). The template's demos
 * leave room for the words in their own drawing; a new one can't know where they are.
 */
export function roomFor(s: Slide, at: number): { x: number; y: number; w: number; h: number } {
  const box = free(s)[at].box ?? {};
  const [L, T] = [Math.max(4, box.x ?? 5), Math.max(13, box.y ?? 14)];
  const [R, B] = [Math.min(96, (box.x ?? 5) + (box.w ?? 90)), Math.min(95, (box.y ?? 14) + (box.h ?? 80))];
  const pad = 2.5;
  const taken = free(s).flatMap((el, i) => {
    if (i === at || el.hidden || el.box?.x === undefined || el.box.y === undefined) return [];
    const { x, y } = el.box;
    const w = el.box.w ?? 20;
    let h = el.box.h;
    let width = w;
    if (el.kind === 'text') {
      const size = el.style?.size ?? 1.2;
      const rows = el.value.split('\n').map((l) => Math.max(1, Math.ceil((l.length * size * 0.52) / w)));
      h = rows.reduce((a, b) => a + b, 0) * size * (el.style?.leading ?? 1.3) * (16 / 9);
      // A short text in a wide box only takes its own width.
      if (rows.every((r) => r === 1) && !el.style?.align) width = Math.min(w, Math.max(...el.value.split('\n').map((l) => l.length)) * size * 0.6);
    }
    return [{ l: x - pad, t: y - pad * 1.5, r: x + width + pad, b: y + (h ?? 6) + pad * 1.5 }];
  });
  const xs = [...new Set([L, R, ...taken.flatMap((o) => [o.l, o.r])])].filter((v) => v >= L && v <= R).sort((a, b) => a - b);
  const ys = [...new Set([T, B, ...taken.flatMap((o) => [o.t, o.b])])].filter((v) => v >= T && v <= B).sort((a, b) => a - b);
  let best = { x: L, y: T, w: R - L, h: B - T };
  let top = 0;
  for (const l of xs)
    for (const r of xs) {
      if (r - l < 22) continue;
      for (const t of ys)
        for (const b of ys) {
          if (b - t < 24 || (r - l) * (b - t) <= top) continue;
          if (taken.some((o) => o.l < r && o.r > l && o.t < b && o.b > t)) continue;
          top = (r - l) * (b - t);
          best = { x: l, y: t, w: r - l, h: b - t };
        }
    }
  return best;
}

async function rebuildDemo(ai: AiService, deck: Deck, s: Slide, brief: string, client: string, box: { w: number; h: number }): Promise<{ html: string; name: string }> {
  const el = free(s)[demoOf(s)];
  if (el?.kind !== 'widget') throw new Error('No interactive part');
  // The old one's styles: type sizes, line weights and buttons, so the new one belongs to the same deck.
  const css = (/<style[^>]*>([\s\S]*?)<\/style>/.exec(el.html)?.[1] ?? '').slice(0, 6000);
  return ai.widget({
    prompt: `For a pitch deck by COdesign for ${client}. ${brief}
It takes the place of another demo in the same deck: match that deck's design (thin line drawings, quiet type, small labels, the same kind of
buttons, lots of air). The page has its own title and text beside it: put no title, logo, client name or intro in it. Everything fits the given
size without scrolling, texts are readable at that size and nothing overlaps. Never write prices.${css ? `\nThe old demo's CSS, for its sizes, weights and colors only:\n${css}` : ''}`,
    look: lookOf(deck, s),
    size: { w: Math.round((box.w / 100) * 1280), h: Math.round((box.h / 100) * 720) },
  });
}

/** The written pages as one deck: pages that repeat each other agree, and "see a demo" buttons lead to one. */
export function joinPages(before: Slide[], after: Map<string, Slide>): void {
  const [one, two] = ['s-line-11', 's-line-12'].map((id) => ({ tpl: before.find((s) => s.id === id), now: after.get(id) }));
  if (one.tpl && one.now && two.tpl && two.now && !one.now.hidden && isWritten(one.tpl) && isWritten(two.tpl))
    after.set(two.now.id, sameWords(one.tpl, one.now, two.tpl, two.now));
  const close = after.get('s-line-14');
  if (!close) return;
  // The template's button opened the other client's demo.
  const demo = before.map((s) => after.get(s.id)!).find((s) => s && !s.hidden && hasDemo(s) && !['s-line-11', 's-line-12'].includes(s.id));
  after.set(
    close.id,
    withFree(
      close,
      free(close).map((el) => (el.group !== 'card-1' || el.link ? el : demo ? { ...el, link: `#slide:${demo.id}` } : { ...el, hidden: true })),
    ),
  );
}

// ---------- words ----------

const WORDS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['words', 'notes'],
  properties: {
    words: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: ['i', 'text'], properties: { i: { type: 'integer' }, text: { type: 'string' } } },
    },
    notes: { type: 'string', description: 'Speaker notes for this page: 1–3 plain sentences on what to say' },
  },
};

export interface PageBrief {
  voice: string;
  /** Client, brief, research and pitch plan (the same text for every page, so it is cached). */
  context: string;
  client: string;
  /** Generating again: the PM's tone and instructions; the page already is this client's. */
  again?: string;
}

/** One page rewritten for the client. Throws when Claude leaves too much of the old text unanswered. */
export async function writePage(ai: AiService, deck: Deck, slide: Slide, brief: PageBrief, demo?: DemoPlan): Promise<{ slide: Slide; warning?: string }> {
  const at = demoOf(slide);
  if (at < 0 || !demo || demo.action === 'adapt') return { slide: await writeWords(ai, slide, brief, deck.theme.fonts) };
  // A demo that is replaced: its words are nobody's any more (switched off, it isn't on the list).
  const page = withFree(slide, free(slide).map((el, i) => (i === at ? { ...el, hidden: true } : el)));
  const written = await writeWords(ai, page, brief, deck.theme.fonts);
  if (demo.action === 'skip') return { slide: { ...written, hidden: true }, warning: 'Hidden: its demo doesn’t fit this client' };
  // Built for the room the new words leave.
  const box = roomFor(written, at);
  const build = () => rebuildDemo(ai, deck, slide, demo.brief, brief.client, box);
  const built = await build().catch(() => build().catch(() => null)); // one retry
  if (!built) return { slide: { ...written, hidden: true }, warning: 'Hidden: its demo could not be built. Show it and add one with Ask AI' };
  return {
    slide: withFree(
      written,
      free(written).map((el, i) => {
        if (i !== at || el.kind !== 'widget') return el;
        const { hidden: _h, width: _w, ...rest } = el;
        return { ...rest, html: built.html, name: built.name, box: { ...el.box, ...box } };
      }),
    ),
  };
}

async function writeWords(ai: AiService, page: Slide, brief: PageBrief, fonts: Deck['theme']['fonts']): Promise<Slide> {
  const words = pageWords(page);
  if (!words.length) return page;
  const system = brief.again
    ? `${brief.voice}
You rewrite one page of a pitch deck. The PM asked for a new version. You get the page's words as a numbered list: answer with the same list, every number
once, written fresh by the PM's preferences below. Same role and about the same length for each (never over "max" characters). If the current text names a
different client, ignore its facts. Don't invent facts about the client. Never write prices or amounts. Plain text only.

## PM's preferences
${brief.again}`
    : `${brief.voice}
You write one page of a pitch deck. You get the words of the same page from a deck for a DIFFERENT client as a numbered list: answer with the same list, every
number once, with new words for this client. Keep each text's role, tone and length (never over "max" characters; short labels stay short). A text with
"lines" keeps its line breaks: that many lines, each at most "lines.max" characters. The design is fixed and each text sits in its own place. Texts that are the same for every client (COdesign's name, contacts, generic headings) may stay word for
word. Never reuse the other client's name, product, facts or page names. Don't invent facts about the client; when unsure, stay general. "demo" texts belong to an
interactive part of the page: keep them consistent with each other. "number" entries are plain numbers. Never write prices or amounts. Plain text only.`;
  const ask = (list: typeof words) =>
    ai.json<{ words: { i: number; text: string }[]; notes: string }>({
      system,
      content: [
        { type: 'text', text: brief.context, cache_control: { type: 'ephemeral' } },
        {
          type: 'text',
          text: `Page: ${page.label}\n${page.fill?.guide ? `What it is for: ${page.fill.guide}\n` : ''}\n${brief.again ? 'The page now' : 'The page from the other deck'}:\n${JSON.stringify(list, null, 1)}`,
        },
      ],
      schema: WORDS_SCHEMA,
      effort: 'medium',
    });
  const first = await ask(words).catch(() => ask(words)); // one retry
  const got = new Map((first.words ?? []).map((w) => [w.i, String(w.text ?? '')]));
  const missing = words.filter((w) => !got.has(w.i));
  if (missing.length) {
    const more = await ask(missing).catch(() => null);
    for (const w of more?.words ?? []) if (missing.some((m) => m.i === w.i)) got.set(w.i, String(w.text ?? ''));
  }
  const left = words.filter((w) => !got.has(w.i));
  if (left.length > words.length * 0.15) throw new Error('Claude left part of this page unwritten');
  // The few still missing: nothing rather than another client's words.
  if (!brief.again) for (const w of left) got.set(w.i, '');
  const next = withPageWords(
    page,
    [...got].map(([i, text]) => ({ i, text })),
    brief.client,
    fonts,
  );
  const notes = String(first.notes ?? '').trim();
  return blankPrices({ ...next, notes: notes ? notes.slice(0, 1200) : undefined });
}

// ---------- references ----------

const PAGE = { w: 88.75, h: 80, y: 10 };

/** Reference pages show the library's best matches, one each; pages left over are hidden, all of them when there are none. */
export function fillPageReferences(slides: Slide[], items: ReferenceItem[]): Slide[] {
  const queue = [...items];
  const out = slides.map((s) => {
    if (!s.fixed || s.fill?.mode !== 'references') return s;
    const list = free(s);
    const at = list.findIndex((el) => el.kind === 'image' && (el.box?.w ?? 0) > 40);
    if (at < 0) return s; // the part's opening page: below
    const item = queue.shift();
    if (!item) return { ...s, hidden: true };
    const ratio = item.sectionBox && !item.customImage ? item.sectionBox.width / Math.max(1, item.sectionBox.height) : 1.9;
    // As wide as the page's picture, or narrower when that would be too tall.
    const w = Math.min(PAGE.w, (PAGE.h * 9 * ratio) / 16);
    const h = (w / ratio) * (16 / 9);
    const label = [item.siteName, item.section].filter(Boolean).join(' · ');
    return {
      ...withFree(
        s,
        list.map((el, i) => {
          if (i === at && el.kind === 'image')
            return { ...el, src: item.sectionUrl ?? '', alt: label, crop: undefined, link: item.url, box: { ...el.box, x: 50 - w / 2, y: PAGE.y + (PAGE.h - h) / 2, w } };
          return el.kind === 'text' ? { ...el, value: label } : el;
        }),
      ),
      label: `Reference · ${item.siteName}`,
      hidden: false,
      notes: item.notes || undefined,
    };
  });
  const any = items.length > 0;
  return out.map((s, i) => (slides[i].fixed && slides[i].fill?.mode === 'references' && out[i] === slides[i] ? { ...s, hidden: !any } : s));
}
