import type { Deck } from './deck';
import { DECO_KEY } from './decor';
import { clientOff } from './logos';
import { visibleSlides } from './utils';

/** Keys whose values are internal to COdesign and never go to a client. */
const INTERNAL_KEYS = new Set(['addedBy', 'refId']);

/** Deck as the client sees it: shown slides only, no research, brief or internal notes. */
export function clientDeck(deck: Deck): Deck {
  const copy = structuredClone(deck) as Deck & Record<string, unknown>;
  delete copy.research;
  delete copy.brief;
  delete copy.template;
  delete copy.templateId;
  delete copy.settings.review;
  delete copy.settings.stage;
  delete (copy.theme as { brandKit?: unknown }).brandKit;
  copy.createdBy = 'COdesign';
  // Speaker notes stay with the presenter.
  copy.slides = visibleSlides(copy).map(({ notes: _n, section: _s, fill: _f, ...s }) => s);
  // Only the custom HTML scenes the shown slides use.
  if (copy.theme.scenes?.length) {
    const used = new Set(copy.slides.map((s) => (s.scene?.preset === 'custom' ? s.scene.custom : undefined)));
    copy.theme = { ...copy.theme, scenes: copy.theme.scenes.filter((sc) => used.has(sc.id)) };
  }
  const scrub = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(scrub);
    else if (node && typeof node === 'object') {
      const o = node as Record<string, unknown>;
      for (const k of Object.keys(o)) {
        const v = o[k] as { kind?: unknown; hidden?: unknown } | null;
        // Switched-off elements don't show; their content doesn't travel either.
        if (INTERNAL_KEYS.has(k) || (v && typeof v === 'object' && typeof v.kind === 'string' && v.hidden)) delete o[k];
        else scrub(o[k]);
      }
      // …same for switched-off elements in lists (free elements, steps).
      for (const k of Object.keys(o)) {
        const v = o[k];
        if (Array.isArray(v))
          o[k] = v.filter(
            (x) =>
              !(
                x &&
                typeof x === 'object' &&
                typeof (x as { kind?: unknown }).kind === 'string' &&
                (x as { hidden?: unknown }).hidden
              ),
          );
      }
    }
  };
  copy.slides.forEach((s) => {
    // Template decorations (logo, rules, footer…) stay as stored: a switched-off one must stay off,
    // and leaving it out would bring back its default. They hold no internal notes.
    const { [DECO_KEY]: deco, ...rest } = s.content;
    // The logo wall shows logos only: a client without one, or switched off, leaves nothing behind (its place is kept).
    if (s.block === 'clientele')
      for (const k of ['international', 'local']) {
        const list = rest[k];
        if (Array.isArray(list)) rest[k] = list.map((c) => (clientOff(c) || !(c as { logo?: { src?: string } }).logo?.src ? {} : c)) as typeof list;
      }
    scrub(rest);
    s.content = deco === undefined ? rest : { ...rest, [DECO_KEY]: deco };
  });
  return copy;
}

