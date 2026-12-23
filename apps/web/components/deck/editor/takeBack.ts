import { FREE_KEY, getAt, isElement, setAt, type Content, type ContentNode, type Deck, type DeckElement } from '@pm-deck/shared';

/**
 * Taking one delete back. Each `restore` works on the content as it is now, so edits made since stay, and returns the
 * very same object when there is nothing left to bring back (Ctrl+Z already did): that is how a stale Undo is spotted.
 */
export interface Removed {
  /** "Deleted the text". */
  text: string;
  restore: (now: Content) => Content;
  /** The undo no longer makes sense for this content. */
  stale: (now: Content) => boolean;
}

/** Items taken out of lists (cards, clients, free elements), and template elements switched off. */
export function removedItems(before: Content, gone: { array: string; index: number }[], hidden: string[], text: string): Removed {
  const items = gone
    .map((g) => ({ ...g, node: (getAt(before, g.array) as ContentNode[])[g.index] }))
    .sort((a, b) => a.index - b.index);
  const restore = (now: Content) => {
    let next = now;
    for (const { array, index, node } of items) {
      const list = (getAt(next, array) as ContentNode[] | undefined) ?? [];
      if (!Array.isArray(list) || list.includes(node)) continue;
      next = setAt(next, array, [...list.slice(0, index), node, ...list.slice(index)] as ContentNode);
    }
    for (const path of hidden) {
      const el = getAt(next, path);
      if (!isElement(el) || !el.hidden) continue;
      const { hidden: _hidden, ...shown } = el;
      next = setAt(next, path, shown as unknown as ContentNode);
    }
    return next;
  };
  return { text, restore, stale: (now) => restore(now) === now };
}

/** Something in `next` is shorter than it was: a table's rows or columns, a chart's data, a widget's options. */
const shrank = (prev: unknown, next: unknown): boolean => {
  if (!prev || !next || typeof prev !== 'object' || typeof next !== 'object' || prev === next) return false;
  if (Array.isArray(prev)) return Array.isArray(next) && (next.length < prev.length || prev.some((p, i) => shrank(p, next[i])));
  return Object.entries(prev).some(([k, v]) => shrank(v, (next as Record<string, unknown>)[k]));
};

/** What a write at `path` deletes, if anything: list items, a picture, rows. */
export function removedBy(before: Content, path: string, next: ContentNode, itemName: (array: string) => string): Removed | null {
  const prev = getAt(before, path);
  if (Array.isArray(prev) && Array.isArray(next)) {
    const list = next as ContentNode[];
    if (list.length >= prev.length || !list.every((n) => typeof n === 'object' && (prev as ContentNode[]).includes(n))) return null;
    const gone = (prev as ContentNode[]).flatMap((n, index) => (list.includes(n) ? [] : [{ array: path, index }]));
    return removedItems(before, gone, [], `Deleted ${gone.length > 1 ? `${gone.length} items` : `the ${itemName(path)}`}`);
  }
  if (!isElement(prev) || !isElement(next) || prev.kind !== next.kind) return null;
  const pic = (el: DeckElement) => (el.kind === 'image' ? el.src : el.kind === 'shape' ? el.image?.src : el.kind === 'embed' ? el.poster : undefined);
  const text = pic(prev) && !pic(next) ? 'Removed the picture' : shrank(prev, next) ? 'Deleted from the ' + (prev.kind === 'widget' ? 'interactive element' : prev.kind === 'image' ? 'picture' : prev.kind) : null;
  if (!text) return null;
  return {
    text,
    restore: (now) => setAt(now, path, prev as unknown as ContentNode),
    // Edited again since: only Ctrl+Z goes back through that in order.
    stale: (now) => getAt(now, path) !== next,
  };
}

/** The index path of a free element, or null. */
export const freeIndex = (path: string) => {
  const p = path.split('.');
  return p[0] === FREE_KEY && p.length === 2 ? Number(p[1]) : null;
};

/** Deleted slides put back where they were, after the slide they followed; everything else stays as it is now. */
export function putSlidesBack(d: Deck, before: Deck, gone: string[]): Deck {
  const slides = [...d.slides];
  before.slides.forEach((s, i) => {
    if (!gone.includes(s.id) || slides.some((x) => x.id === s.id)) return;
    let at = 0;
    for (let j = i - 1; j >= 0 && !at; j--) at = slides.findIndex((x) => x.id === before.slides[j].id) + 1;
    slides.splice(at, 0, s);
  });
  return { ...d, slides };
}
