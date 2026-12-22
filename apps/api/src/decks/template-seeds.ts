import { GRAPHITE_WIDGETS, LINE_WIDGETS, type SeedWidget } from './template-widgets';
import {
  blankSlide,
  DECO_KEY,
  FREE_KEY,
  decorDefaults,
  sampleDeck,
  STARTER_TEMPLATE_IDS,
  type Content,
  type Deck,
  type DeckElement,
  type Slide,
  type SlideLayout,
  type TextElement,
} from '@pm-deck/shared';

/**
 * The COdesign templates every workspace starts with. Each is the sample deck's slides with a look of its own:
 * the house style, and two taken from proposals the team made by hand (as HTML): Graphite (Doreen Group website
 * revamp) and Line (Make Your Room). Their skins (`theme.skin`) carry the type, rules and backgrounds; the slides
 * here carry the page colors, layouts and which decorations show.
 */
export const HOUSE_TEMPLATE_ID = 'codesign-template';
export const GRAPHITE_TEMPLATE_ID = 'graphite-template';
export const LINE_TEMPLATE_ID = 'line-template';
export const SEED_TEMPLATE_IDS = STARTER_TEMPLATE_IDS;

const NAVY = '#06080f';

function base(id: string, title: string, description: string): Deck {
  return {
    ...structuredClone(sampleDeck),
    id,
    title,
    createdBy: 'COdesign',
    createdById: undefined,
    createdVia: 'web',
    template: { official: true, description },
  };
}

/** Change a text element's words (or hide it) where the slide has one. */
function text(slide: Slide | undefined, path: string, value: string | null) {
  const el = slide?.content[path] as DeckElement | undefined;
  if (!el || typeof el !== 'object' || !('kind' in el)) return;
  if (value === null) (el as { hidden?: boolean }).hidden = true;
  else if (el.kind === 'text') el.value = value;
}

/** Store decorations on a slide: `hide` hides them, `set` changes a text decoration's words. */
function deco(slide: Slide, change: { hide?: string[]; set?: Record<string, string> }) {
  const own = (slide.content[DECO_KEY] as Content | undefined) ?? {};
  const defaults = decorDefaults(slide.block);
  for (const k of change.hide ?? []) {
    const el = (own[k] as DeckElement | undefined) ?? defaults[k];
    if (el) own[k] = { ...structuredClone(el), hidden: true } as DeckElement;
  }
  for (const [k, value] of Object.entries(change.set ?? {})) own[k] = { kind: 'text', value } as DeckElement;
  slide.content[DECO_KEY] = own;
}

function look(slide: Slide, surface: Slide['surface'], layout?: SlideLayout, surfaceColor?: string) {
  slide.style = 'regular';
  slide.surface = surface;
  slide.accent = 'neutral';
  if (surfaceColor) slide.surfaceColor = surfaceColor;
  else delete slide.surfaceColor;
  if (layout) slide.layout = { ...slide.layout, ...layout };
}

/** A slide holding one of the proposals' interactive parts (and, for Graphite, its words as text around it). */
function widgetSlide(id: string, w: SeedWidget, texts: TextElement[] = []): Slide {
  return {
    ...blankSlide(),
    id,
    label: w.name,
    style: 'regular',
    ...(w.notes ? { notes: w.notes } : {}),
    content: {
      [FREE_KEY]: [{ kind: 'widget', name: w.name, html: w.html, width: w.width, box: { ...w.box, z: 1 } }, ...texts],
    },
  };
}

/** Insert slides after the slide with this id (at the end when it isn't there). */
function insertAfter(d: Deck, afterId: string, slides: Slide[]) {
  const i = d.slides.findIndex((s) => s.id === afterId);
  d.slides.splice(i < 0 ? d.slides.length : i + 1, 0, ...slides);
}

/** Doreen's words around each live part: label, title, lead and notes, placed as on the 1920 x 1080 page. */
const GRAPHITE_TEXTS: Record<string, Array<[TextElement['role'], string, number, number, number, TextElement['style']?]>> = {
  library: [
    ['eyebrow', 'THE CO FOR ALL MODEL · OUR LIBRARY', 128, 126, 1664],
    ['title', 'Ten Years, Kept', 128, 186, 1664],
    ['body', 'A library of tested components and design directions, refined across a decade of work.', 128, 340, 612],
    ['body', 'Every piece has already been designed, built and proven on live projects.\n\nWe start {client}’s website from that, not from a blank page.', 128, 520, 612, { scale: 0.76, color: '#8a8c90' }],
  ],
  effort: [
    ['eyebrow', 'THE CO FOR ALL MODEL · EFFORT', 128, 126, 1664],
    ['title', 'Lighter Where It Counts', 128, 186, 1664],
    ['body', 'Far less design effort. A little less development.', 128, 340, 571],
    ['body', 'The same team and the same standard of build. The saving comes mostly from UX and UI design, which the library has already done.', 128, 470, 571, { scale: 0.72, color: '#8a8c90' }],
  ],
  components: [
    ['eyebrow', 'THE CO FOR ALL MODEL · COMPONENTS', 128, 126, 1664],
    ['title', 'A Library, Made Yours', 128, 186, 1664],
  ],
};

const placed = ([role, value, x, y, w, style]: [TextElement['role'], string, number, number, number, TextElement['style']?]): TextElement => ({
  kind: 'text',
  role,
  value,
  ...(style ? { style } : {}),
  box: { x: +(x / 19.2).toFixed(3), y: +(y / 10.8).toFixed(3), w: +(w / 19.2).toFixed(3), z: 2 },
});

export function houseTemplate(): Deck {
  return base(HOUSE_TEMPLATE_ID, 'COdesign', 'Our house style: dark pages, Poppins headings, live scenes.');
}

/**
 * Graphite (Doreen Group proposal): graphite pages lit softly from one side with film grain, thin Poppins headings
 * in grey, letter-spaced labels, flat cards with the middle one lifted, the wave behind title and section pages.
 */
export function graphiteTemplate(): Deck {
  const d = base(
    GRAPHITE_TEMPLATE_ID,
    'Graphite',
    'From the Doreen Group proposal: graphite pages, thin grey Poppins, soft light and grain, quiet cards.',
  );
  d.theme = {
    ...d.theme,
    base: 'dark',
    defaultLayer: 'regular',
    skin: 'graphite',
    fonts: { display: 'poppins', body: 'poppins' },
    transition: { kind: 'fade', duration: 0.6, continuous: false },
  };
  const by = (id: string) => d.slides.find((s) => s.id === id);
  for (const s of d.slides) {
    look(s, 'deck', s.block === 'divider' ? { variant: 'solid' } : undefined);
    deco(s, { hide: ['footLabel', 'footNum'] });
  }
  const cover = by('s-cover');
  if (cover) {
    look(cover, 'deck', { variant: 'bottom', art: false });
    text(cover, 'eyebrow', null);
    text(cover, 'title', 'Doreen Group\nWebsite Revamp');
    text(cover, 'subtitle', 'Prepared by COdesign · December 2026');
  }
  const contact = by('s-contact');
  if (contact) look(contact, 'deck', { variant: 'centered', art: false });
  const hero = by('s-brand-hero');
  if (hero) look(hero, 'dark');
  // The CO for All pages: the library, the effort it saves and the component demo, live.
  insertAfter(
    d,
    's-cms',
    GRAPHITE_WIDGETS.map((w) => {
      const slide = widgetSlide(`s-live-${w.id}`, w, (GRAPHITE_TEXTS[w.id ?? ''] ?? []).map(placed));
      look(slide, 'deck');
      deco(slide, { hide: ['footLabel', 'footNum'] });
      return slide;
    }),
  );
  text(by('s-div-2'), 'title', 'The Website');
  text(by('s-div-2'), 'desc', 'A calm, confident site that the Brand Team can keep fresh without a developer.');
  return d;
}

/**
 * Line (Make Your Room proposal): black, deep navy and white pages in turn; wide Archivo headlines, Inter Tight
 * text, hairlines instead of boxes, the COdesign mark top left and the client's name top right.
 */
export function lineTemplate(): Deck {
  const d = base(
    LINE_TEMPLATE_ID,
    'Line',
    'From the Make Your Room proposal: black, navy and white pages, wide Archivo headlines, hairlines, one idea per page.',
  );
  d.theme = {
    ...d.theme,
    base: 'dark',
    defaultLayer: 'regular',
    skin: 'line',
    fonts: { display: 'archivo', body: 'inter-tight' },
    transition: { kind: 'push', duration: 0.8, continuous: false },
    artColors: { weight: 0.8 },
  };
  // The proposal's rhythm: black, white, black, white, navy… (dividers dark, the closing page white).
  const rhythm: Array<[Slide['surface'], string?]> = [['light'], ['dark'], ['light'], ['custom', NAVY], ['light'], ['dark']];
  let body = 0;
  for (const s of d.slides) {
    deco(s, { hide: ['footNum'], set: { footLabel: '{client}' } });
    // The mark already sits top left on every page.
    if (s.block === 'cover' || s.block === 'contact') deco(s, { hide: ['mark'] });
    if (s.block === 'cover') look(s, 'dark', { variant: 'split', art: false });
    else if (s.block === 'divider') look(s, body % 2 ? 'custom' : 'dark', { variant: 'solid' }, body % 2 ? NAVY : undefined);
    else if (s.block === 'contact') look(s, 'light', { variant: 'split', art: false });
    else if (s.block === 'caseStudy') look(s, 'deck');
    else {
      const [surface, color] = rhythm[body++ % rhythm.length];
      look(s, surface, undefined, color);
    }
  }
  // The product pages, live: each one the proposal's page as it was (drawings, steppers, pickers, prices).
  insertAfter(
    d,
    's-cms',
    LINE_WIDGETS.map((w, i) => {
      const slide = widgetSlide(`s-live-${w.n ?? i}`, w);
      if (i === 0) slide.section = 'The product, live';
      if (w.surface === 'navy') look(slide, 'custom', undefined, NAVY);
      else look(slide, w.surface === 'light' ? 'light' : 'dark');
      deco(slide, { hide: ['footNum'], set: { footLabel: '{client}' } });
      return slide;
    }),
  );
  const by = (id: string) => d.slides.find((s) => s.id === id);
  const cover = by('s-cover');
  text(cover, 'eyebrow', 'COdesign · Make Your Room');
  text(cover, 'title', 'See the space before it’s yours.');
  text(cover, 'subtitle', null);
  text(by('s-div-1'), 'title', 'From first wall to last cushion.');
  text(by('s-contact'), 'title', 'Let’s make room.');
  return d;
}

/**
 * `version`: raise it when a starter's seed changes, so stored copies (Supabase, the file store) are written again
 * (the stored one is kept as a version first). 2 = Graphite and Line with their live slides.
 */
export const SEED_TEMPLATES: Array<{ id: string; version: number; build: () => Deck }> = [
  { id: HOUSE_TEMPLATE_ID, version: 1, build: houseTemplate },
  { id: GRAPHITE_TEMPLATE_ID, version: 2, build: graphiteTemplate },
  { id: LINE_TEMPLATE_ID, version: 2, build: lineTemplate },
];
