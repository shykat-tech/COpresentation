import {
  FREE_KEY,
  ITEM_BOX_KEY,
  type Content,
  type ContentNode,
  type Deck,
  type DeckElement,
  type ImageElement,
  type TextElement,
  type TextStyle,
} from './deck';
import { getAt, isElement, setAt } from './utils';

/** Every element under a node, with its path. */
export function walkElements(node: ContentNode, fn: (el: DeckElement, path: string) => void, path = ''): void {
  if (isElement(node)) {
    fn(node, path);
    return;
  }
  if (Array.isArray(node)) node.forEach((n, i) => walkElements(n, fn, path ? `${path}.${i}` : String(i)));
  else if (node && typeof node === 'object')
    for (const [k, v] of Object.entries(node)) walkElements(v as ContentNode, fn, path ? `${path}.${k}` : k);
}

// ---------- Groups ----------

/** Paths of every element in the same group as the element at `path` (itself included); [] when it has none. */
export function groupMembers(content: Content, path: string): string[] {
  const el = getAt(content, path);
  const id = isElement(el) ? el.group : undefined;
  if (!id) return [];
  const out: string[] = [];
  walkElements(content, (e, p) => e.group === id && out.push(p));
  return out;
}

/** Puts the elements at `paths` in one new group (or takes them out of any group when `id` is null). */
export function setGroup(content: Content, paths: string[], id: string | null): Content {
  let next = content;
  for (const p of paths) {
    const el = getAt(next, p);
    if (!isElement(el)) continue;
    const copy = { ...el } as DeckElement;
    if (id) copy.group = id;
    else delete copy.group;
    next = setAt(next, p, copy);
  }
  return next;
}

// ---------- Items (cards, steps, stats… = entries of an array in the content) ----------

export interface ItemLevel {
  /** Path of the array, e.g. "cards" or "cols.0.children". */
  array: string;
  index: number;
  /** Path of the item itself ("cards.1"). */
  path: string;
  count: number;
}

/**
 * The arrays an element sits in, innermost first: `cols.0.children.2` → children #2, then cols #0.
 * Free elements (Insert menu) are not items: they have their own duplicate / delete.
 */
export function itemLevels(content: Content, path: string): ItemLevel[] {
  const parts = path.split('.');
  const out: ItemLevel[] = [];
  for (let i = parts.length - 1; i > 0; i--) {
    if (!/^\d+$/.test(parts[i])) continue;
    const array = parts.slice(0, i).join('.');
    if (array === FREE_KEY) continue;
    const arr = getAt(content, array);
    if (!Array.isArray(arr)) continue;
    out.push({ array, index: Number(parts[i]), path: `${array}.${parts[i]}`, count: arr.length });
  }
  return out;
}

/** A copy that flows in the layout: free placement is dropped, a "chosen" flag isn't copied. */
function freshCopy(node: ContentNode): ContentNode {
  const copy = structuredClone(node);
  const strip = (n: ContentNode) => {
    if (isElement(n)) {
      delete n.box;
      delete n.anim;
      return;
    }
    if (Array.isArray(n)) n.forEach(strip);
    else if (n && typeof n === 'object') {
      delete (n as Content)[ITEM_BOX_KEY];
      Object.values(n).forEach((v) => strip(v as ContentNode));
    }
  };
  strip(copy);
  if (copy && typeof copy === 'object' && !Array.isArray(copy) && !isElement(copy) && 'chosen' in copy)
    (copy as Content).chosen = false;
  return copy;
}

export function duplicateItem(content: Content, array: string, index: number): Content {
  const arr = getAt(content, array);
  if (!Array.isArray(arr) || !arr[index]) return content;
  const next = [...arr];
  next.splice(index + 1, 0, freshCopy(arr[index]));
  return setAt(content, array, next);
}

/** Paste a copied item (card, step…) at the end of `array`, flowing in the layout like a duplicate. */
export function appendItem(content: Content, array: string, item: ContentNode): Content {
  const arr = getAt(content, array);
  if (!Array.isArray(arr)) return content;
  return setAt(content, array, [...arr, freshCopy(item)]);
}

export function removeItem(content: Content, array: string, index: number): Content {
  const arr = getAt(content, array);
  if (!Array.isArray(arr) || arr.length <= 1) return content;
  return setAt(
    content,
    array,
    arr.filter((_, i) => i !== index),
  );
}

export function moveItem(content: Content, array: string, index: number, to: number): Content {
  const arr = getAt(content, array);
  if (!Array.isArray(arr) || to < 0 || to >= arr.length || to === index) return content;
  const next = [...arr];
  const [it] = next.splice(index, 1);
  next.splice(to, 0, it);
  return setAt(content, array, next);
}

/** Same sub-path inside another item: `cards.1.title` with item cards.1 → cards.2 gives `cards.2.title`. */
export function retarget(path: string, item: string, array: string, index: number): string {
  return `${array}.${index}${path.slice(item.length)}`;
}

// ---------- Build animations ----------

/** Number of click steps on a slide (highest `anim.step` of a shown element). */
export function slideSteps(content: Content): number {
  let max = 0;
  walkElements(content, (el) => {
    if (!el.hidden && el.anim?.step) max = Math.max(max, el.anim.step);
  });
  return max;
}

// ---------- Styles ----------

/** Give every text element with this role the style (the deck-wide "apply to all"). */
export function styleAllText(content: Content, role: TextElement['role'], style: TextStyle | undefined): Content {
  let next = content;
  walkElements(content, (el, path) => {
    if (el.kind !== 'text' || el.role !== role || el.lock === 'admin') return;
    const t: TextElement = { ...el };
    if (style) t.style = { ...style };
    else delete t.style;
    next = setAt(next, path, t);
  });
  return next;
}

/** Fields that belong to the PM's layout choices, not the element's content: an AI rewrite keeps them. */
export function keepMeta<T extends DeckElement>(next: T, original: DeckElement): T {
  const out = { ...next } as T;
  for (const k of ['box', 'hidden', 'show', 'link', 'anim', 'lock', 'group'] as const) {
    const v = original[k];
    if (v === undefined) delete (out as DeckElement)[k];
    else (out as unknown as Record<string, unknown>)[k] = v;
  }
  if (out.kind === 'image' && original.kind === 'image' && original.fx) out.fx = original.fx;
  return out;
}

// ---------- Brand locks ----------

/**
 * Saves by someone who isn't an admin: admin-locked elements stay exactly as stored, and nobody but an
 * admin can add an admin lock (it becomes a normal lock). Slides are matched by id, elements by path.
 */
/**
 * The free layer is a list, so its places shift when something is added or removed: brand-locked free elements
 * go back as they were, at their old places; any other one claiming a brand lock keeps a normal lock.
 */
function lockFree(prev: Content | undefined, next: Content): Content {
  const was = Array.isArray(prev?.[FREE_KEY]) ? (prev[FREE_KEY] as DeckElement[]) : [];
  const locked = was.map((el, i) => [i, el] as const).filter(([, el]) => isElement(el) && el.lock === 'admin');
  const now = Array.isArray(next[FREE_KEY]) ? (next[FREE_KEY] as DeckElement[]) : [];
  if (!locked.length && !now.some((el) => isElement(el) && el.lock === 'admin')) return next;
  const kept = locked.map(([, el]) => JSON.stringify(el));
  const list = now
    .filter((el) => !(isElement(el) && el.lock === 'admin' && kept.includes(JSON.stringify(el))))
    .map((el) => (isElement(el) && el.lock === 'admin' ? { ...el, lock: 'pm' as const } : el));
  for (const [i, el] of locked) list.splice(Math.min(i, list.length), 0, el);
  return { ...next, [FREE_KEY]: list };
}

export function enforceAdminLocks(before: Deck | null, after: Deck): Deck {
  const old = new Map((before?.slides ?? []).map((s) => [s.id, s]));
  const slides = after.slides.map((s) => {
    const prev = old.get(s.id);
    let content = lockFree(prev?.content, s.content);
    // New admin locks from a non-admin: keep the lock, but as a normal one.
    walkElements(content, (el, path) => {
      if (el.lock !== 'admin' || path.startsWith(`${FREE_KEY}.`)) return;
      const was = prev ? getAt(prev.content, path) : undefined;
      if (!isElement(was) || was.lock !== 'admin') content = setAt(content, path, { ...el, lock: 'pm' });
    });
    // Locked by an admin before: put back exactly as it was.
    if (prev)
      walkElements(prev.content, (el, path) => {
        if (el.lock !== 'admin' || path.startsWith(`${FREE_KEY}.`)) return;
        const parent = path.includes('.') ? path.slice(0, path.lastIndexOf('.')) : '';
        // Only where the place still exists (the PM may have removed the whole item or slide).
        if (parent && getAt(content, parent) === undefined) return;
        content = setAt(content, path, el);
      });
    return content === s.content ? s : { ...s, content };
  });
  return { ...after, slides };
}

/** The picture mirrored the other way along one axis (Shift+H / Shift+V); `false` is never stored. */
export function flipped(el: ImageElement, axis: 'x' | 'y'): ImageElement {
  const key = axis === 'x' ? 'flipX' : 'flipY';
  const out = { ...el };
  if (el[key]) delete out[key];
  else out[key] = true;
  return out;
}
