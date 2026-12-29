import { blankSlide, FREE_KEY, sampleDeck, STARTER_TEMPLATE_IDS, type Deck, type DeckElement, type Slide } from '@pm-deck/shared';
import { PAGE_FILL } from './template-fill';
import { GRAPHITE_PAGES, LINE_PAGES, type TemplatePage } from './template-pages';

/**
 * The COdesign templates every workspace starts with: the house style (the sample deck, also what a deck starts from
 * when no template is picked), and the two proposals the team made by hand as HTML, page for page: Graphite (Doreen
 * Group website revamp) and Line (Make Your Room). Their skins (`theme.skin`) style ordinary slides added to them.
 */
export const HOUSE_TEMPLATE_ID = 'codesign-template';
export const GRAPHITE_TEMPLATE_ID = 'graphite-template';
export const LINE_TEMPLATE_ID = 'line-template';
export const SEED_TEMPLATE_IDS = STARTER_TEMPLATE_IDS;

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

/**
 * One page of a proposal as a slide: everything on it is a free element at its exact place (`fixed`). Texts in the
 * template's own fonts say so by role ('display' / 'body'), so the Fonts tab changes every page at once.
 */
const pageSlide =
  (fonts: { display: string; body: string }) =>
  ({ elements, ...page }: TemplatePage): Slide => {
    const role = (el: DeckElement): DeckElement => {
      if (el.kind !== 'text' || !el.style?.font) return el;
      const heading = el.role === 'title' || el.role === 'subtitle';
      const font = el.style.font === fonts.body && (!heading || fonts.display !== fonts.body) ? 'body' : el.style.font === fonts.display ? 'display' : el.style.font;
      return { ...el, style: { ...el.style, font } };
    };
    return {
      ...blankSlide(),
      ...structuredClone(page),
      style: 'regular',
      accent: 'neutral',
      fixed: true,
      ...(PAGE_FILL[page.id] ? { fill: PAGE_FILL[page.id] } : {}),
      content: { [FREE_KEY]: structuredClone(elements).map(role) as never },
    };
  };

export function houseTemplate(): Deck {
  return base(HOUSE_TEMPLATE_ID, 'COdesign', 'Our house style: black and white pages, large thin headings, live scenes in the client’s color.');
}

/**
 * Graphite: the Doreen Group website proposal, page for page (template-pages.ts, made by scripts/import-proposals.mjs):
 * graphite pages with soft light and grain, thin Poppins headings, quiet cards, and its live parts.
 */
export function graphiteTemplate(): Deck {
  const d = base(GRAPHITE_TEMPLATE_ID, 'Graphite', 'The Doreen Group proposal, page for page: graphite pages, thin grey Poppins, soft light and grain, live demos.');
  d.client = { name: 'Doreen Group', industry: 'Real estate & conglomerate' };
  d.theme = {
    ...d.theme,
    base: 'dark',
    defaultLayer: 'regular',
    skin: 'graphite',
    fonts: { display: 'poppins', body: 'poppins' },
    transition: { kind: 'fade', duration: 0.5, continuous: false },
  };
  d.slides = GRAPHITE_PAGES.map(pageSlide({ display: 'poppins', body: 'poppins' }));
  return d;
}

/**
 * Line: the Make Your Room proposal, page for page: black, navy and white pages, wide Archivo headlines, hairlines,
 * and its interactive pages (steps, finishes, fit, walk-through, price builders) with their content as data.
 */
export function lineTemplate(): Deck {
  const d = base(LINE_TEMPLATE_ID, 'Line', 'The Make Your Room proposal, page for page: black, navy and white pages, wide Archivo headlines, interactive demos and price builders.');
  d.client = { name: 'Make Your Room', industry: 'Interiors & property' };
  d.theme = {
    ...d.theme,
    base: 'dark',
    defaultLayer: 'regular',
    skin: 'line',
    fonts: { display: 'archivo', body: 'inter-tight' },
    transition: { kind: 'push', duration: 0.8, continuous: false },
    artColors: { weight: 0.8 },
  };
  d.slides = LINE_PAGES.map(pageSlide({ display: 'archivo', body: 'inter-tight' }));
  return d;
}

/**
 * `version`: raise it when a starter's seed changes, so stored copies (Supabase, the file store) are written again
 * (the stored one is kept as a version first). 3–4 = Graphite and Line are the proposals themselves, page for page.
 * COdesign 4 = the `studio` skin.
 */
export const SEED_TEMPLATES: Array<{ id: string; version: number; build: () => Deck }> = [
  { id: HOUSE_TEMPLATE_ID, version: 4, build: houseTemplate },
  { id: GRAPHITE_TEMPLATE_ID, version: 4, build: graphiteTemplate },
  { id: LINE_TEMPLATE_ID, version: 4, build: lineTemplate },
];
