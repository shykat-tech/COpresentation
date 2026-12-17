import type { Deck, Slide } from './deck';

/** Find & replace across a deck's texts: text elements, button labels and texts inside shapes. */
export interface FindOptions {
  matchCase?: boolean;
  wholeWord?: boolean;
}

export interface FindMatch {
  slideId: string;
  /** Path of the element in the slide's content, e.g. `cards.1.title` or `_free.0.text`. */
  path: string;
  /** The element's whole text. */
  text: string;
  /** Matches in this element. */
  count: number;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function pattern(query: string, opts: FindOptions): RegExp | null {
  if (!query) return null;
  const body = escapeRe(query);
  return new RegExp(opts.wholeWord ? `(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])` : body, `gu${opts.matchCase ? '' : 'i'}`);
}

type TextHolder = { kind: string; value?: unknown; label?: unknown; rich?: unknown };

/** Calls `fn` for every text in a content tree, with its path and the key that holds the text. */
function walk(node: unknown, path: string, fn: (el: TextHolder, path: string, key: 'value' | 'label') => void) {
  if (Array.isArray(node)) node.forEach((n, i) => walk(n, path ? `${path}.${i}` : String(i), fn));
  else if (node && typeof node === 'object') {
    const o = node as Record<string, unknown>;
    if (typeof o.kind === 'string') {
      if (o.kind === 'text' && typeof o.value === 'string') fn(o as TextHolder, path, 'value');
      else if (o.kind === 'button' && typeof o.label === 'string') fn(o as TextHolder, path, 'label');
      else if (o.kind === 'shape' && o.text && typeof o.text === 'object') walk(o.text, `${path}.text`, fn);
      return;
    }
    for (const k of Object.keys(o)) walk(o[k], path ? `${path}.${k}` : k, fn);
  }
}

export function findInDeck(deck: Deck, query: string, opts: FindOptions = {}): FindMatch[] {
  const re = pattern(query, opts);
  if (!re) return [];
  const out: FindMatch[] = [];
  for (const slide of deck.slides)
    walk(slide.content, '', (el, path, key) => {
      const text = el[key] as string;
      const count = text.match(re)?.length ?? 0;
      if (count) out.push({ slideId: slide.id, path, text, count });
    });
  return out;
}

const html = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Replaces every match (or only the matches in `only`: "slideId:path" keys) and returns the new deck and
 * how many were replaced. Part-of-text formatting (`rich`) is updated where the match sits inside one run;
 * otherwise the text simply loses it (see richFor).
 */
export function replaceInDeck(
  deck: Deck,
  query: string,
  replacement: string,
  opts: FindOptions = {},
  only?: Set<string>,
): { deck: Deck; count: number } {
  const re = pattern(query, opts);
  if (!re) return { deck, count: 0 };
  let count = 0;
  const slides: Slide[] = deck.slides.map((slide) => {
    let changed = false;
    const content = structuredClone(slide.content);
    walk(content, '', (el, path, key) => {
      if (only && !only.has(`${slide.id}:${path}`)) return;
      const text = el[key] as string;
      const n = text.match(re)?.length ?? 0;
      if (!n) return;
      count += n;
      changed = true;
      (el as Record<string, unknown>)[key] = text.replace(re, () => replacement);
      if (typeof el.rich === 'string') {
        const reHtml = pattern(html(query), opts)!;
        el.rich = el.rich
          .split(/(<[^>]*>)/)
          .map((part) => (part.startsWith('<') ? part : part.replace(reHtml, () => html(replacement))))
          .join('');
      }
    });
    return changed ? { ...slide, content } : slide;
  });
  return { deck: count ? { ...deck, slides } : deck, count };
}
