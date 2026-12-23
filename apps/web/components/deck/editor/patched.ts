import { DEFAULT_SCENE, flipPage, pageInk, resolveLayer, type Deck, type Slide } from '@pm-deck/shared';
import { slideTheme } from '../theme';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * A slide with a change to its settings. Ordinary slides take their text colors from the page; a fixed page
 * (`Slide.fixed`) has its own, so a new page color switches off the picture over it and, when the page goes from dark to
 * light (or back), turns the page's grays with it. Switching the picture on again brings back the tone it had.
 */
export function patched(deck: Deck, slide: Slide, patch: Partial<Slide>): Slide {
  let next: Slide = { ...slide, ...patch };
  if (!slide.fixed) return next;
  const recolored = ('surface' in patch && patch.surface !== slide.surface) || ('surfaceColor' in patch && patch.surfaceColor !== slide.surfaceColor);
  const picture = 'bg' in patch && !same(patch.bg, slide.bg);
  if (!recolored && !picture) return next;
  const ink = pageInk(slide);
  if (recolored && !('bg' in patch) && slide.bg?.src && !slide.bg.hidden) next = { ...next, bg: { ...slide.bg, hidden: true, tone: ink ?? undefined } };
  const shown = next.bg?.src && !next.bg.hidden ? next.bg : null;
  // Under a picture the page color says nothing: a picture switched on again has the tone it left with.
  const tone = shown ? shown.tone : slideTheme(deck, next).tone;
  return ink && tone && ink !== tone ? flipPage(next) : next;
}

/** A scene color that comes out as the neutral scene (gray on dark pages, pearl on light) on a slide with a brand accent. */
const NEUTRAL_SCENE = '#434353';

/**
 * `to` with the background `from` shows: its scene in the same colors, its page color and picture, and the style that
 * draws them (scenes only show on Immersive slides, and Auto makes only titles, sections and closings Immersive).
 * Words, accent and everything on the slide stay.
 */
export function withBackground(deck: Deck, from: Slide, to: Slide): Slide {
  if (from.id === to.id) return to;
  const patch: Partial<Slide> = { surface: from.surface, surfaceColor: from.surfaceColor };
  // A case study on the deck's page color shows its client's color instead: name the color that shows.
  const own = (s: Slide) => (s.block === 'caseStudy' && (s.surface ?? 'deck') === 'deck' ? (s.content.accent as unknown as string | undefined) : undefined);
  if (own(from)) Object.assign(patch, { surface: 'custom', surfaceColor: own(from) });
  else if (own(to) && (from.surface ?? 'deck') === 'deck') patch.surface = deck.theme.base;

  const scene = { ...DEFAULT_SCENE, ...from.scene };
  const page = patch.surface === 'deck' || !patch.surface ? deck.theme.base : patch.surface;
  // An "Auto" scene color follows the slide's accent: keep the color, not the rule, where the accents differ.
  if (!scene.color && (page === 'dark' || page === 'light') && from.accent !== to.accent) scene.color = from.accent === 'brand' ? deck.theme.brand.primary : NEUTRAL_SCENE;
  patch.scene = scene;

  const layer = resolveLayer(deck, from);
  if (resolveLayer(deck, to) !== layer) patch.style = layer;

  if (from.bg?.src && !from.bg.hidden) patch.bg = { ...from.bg, tone: from.bg.tone ?? pageInk(from) ?? slideTheme(deck, from).tone };
  else if (to.bg?.src && !to.bg.hidden) patch.bg = { ...to.bg, hidden: true, tone: pageInk(to) ?? to.bg.tone };
  return patched(deck, to, patch);
}
