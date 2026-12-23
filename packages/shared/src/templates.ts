import {
  CARD_KEY,
  FREE_KEY,
  ITEM_BOX_KEY,
  type BlockType,
  type Content,
  type ContentNode,
  type Deck,
  type DeckElement,
  type DeckSummary,
  type Slide,
  type SlideType,
} from './deck';
import { stripDecor, withDecor } from './decor';
import { deckSummary, getAt, isElement, setAt } from './utils';

/**
 * Slide types, slide designs and deck templates.
 *
 * A slide's **design** is everything about how it looks, not what it says: the slide's page, accent, style, scene,
 * transition, layout and card look, and for each template element its position, size, text style, effects and
 * whether it shows. Words, pictures, links and the free elements a PM placed are content and are never copied.
 *
 * `applyDesign` copies one slide's design onto another (matched by element path), which serves both
 * "Apply to similar slides" and templates: a template is a deck whose slides are the designs (`applyTemplate`).
 */

// ---------- Slide types ----------

export const SLIDE_TYPES: { id: SlideType; label: string; plural: string; desc: string }[] = [
  { id: 'title', label: 'Title', plural: 'title slides', desc: 'Opens the deck: client and project' },
  { id: 'section', label: 'Section break', plural: 'section breaks', desc: 'Starts a new part of the deck' },
  { id: 'body', label: 'Body', plural: 'body slides', desc: 'Carries the content' },
  { id: 'closing', label: 'Closing', plural: 'closing slides', desc: 'Ends the deck: thanks and contact' },
];

const BLOCK_TYPES: Partial<Record<BlockType, SlideType>> = { cover: 'title', divider: 'section', contact: 'closing' };

/** The type a block's slides have unless a PM sets another. */
export const blockSlideType = (block: BlockType): SlideType => BLOCK_TYPES[block] ?? 'body';

export function slideType(slide: Pick<Slide, 'block' | 'type'>): SlideType {
  return slide.type ?? blockSlideType(slide.block);
}

export const slideTypeLabel = (t: SlideType) => SLIDE_TYPES.find((x) => x.id === t)?.label ?? t;

/**
 * Whether `b` is "like" `a`: the same type, and for body slides the same block too (a Feature slide is like the
 * other Feature slides, not like the Budget).
 */
export function isSimilar(a: Pick<Slide, 'block' | 'type' | 'fixed'>, b: Pick<Slide, 'block' | 'type' | 'fixed'>): boolean {
  // Pages drawn to exact places have no look-alikes: what changes on one goes to the others by itself (applyChange).
  if (a.fixed || b.fixed) return false;
  const t = slideType(a);
  if (t !== slideType(b)) return false;
  return t !== 'body' || a.block === b.block;
}

/** The deck's other slides like this one. */
export function similarSlides(deck: Pick<Deck, 'slides'>, slide: Slide): Slide[] {
  return deck.slides.filter((s) => s.id !== slide.id && isSimilar(slide, s));
}

/** "section breaks", "slides like this one": how the editor names a slide's look-alikes. */
export function similarName(slide: Pick<Slide, 'block' | 'type'>, count: number): string {
  const t = slideType(slide);
  if (t === 'body') return count === 1 ? 'slide like this one' : 'slides like this one';
  const plural = SLIDE_TYPES.find((x) => x.id === t)!.plural;
  return count === 1 ? plural.replace(/s$/, '') : plural;
}

// ---------- Design ----------

/** Slide fields that are design. `layout` only between slides of one block (variants are per block). */
const SLIDE_DESIGN = ['style', 'surface', 'surfaceColor', 'bg', 'accent', 'scene', 'transition', 'cards'] as const;

/** Element fields that are design, for every kind; `box` only where the places match. */
const BASE_DESIGN = ['box', 'hidden', 'show', 'anim'] as const;

const KIND_DESIGN: Record<DeckElement['kind'], readonly string[]> = {
  text: ['style'],
  image: ['frame', 'mockup', 'fx', 'mockupLook', 'flipX', 'flipY'],
  button: [],
  icon: [],
  lineart: ['colors', 'weight'],
  shape: ['shape', 'fill', 'stroke', 'strokeW', 'radius'],
  table: ['header', 'headCol', 'look', 'headFill', 'scale', 'align', 'design'],
  chart: ['type', 'values', 'legend', 'grid', 'scale'],
  embed: ['radius', 'frame', 'mockup', 'viewport', 'start'],
  widget: ['width'],
};

/** Plain content values that are design choices (clientele's logo pills). */
const CONTENT_DESIGN = new Set(['logoStyle', 'logoSize', 'logoGroups']);

type Rec = Record<string, unknown>;
const clone = <T>(v: T): T => (v === undefined ? v : (structuredClone(v) as T));
const isObj = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);

function copyKeys(out: Rec, src: Rec, keys: readonly string[]) {
  for (const k of keys) {
    if (src[k] === undefined) delete out[k];
    else out[k] = clone(src[k]);
  }
}

/** `dst` with `src`'s design. `pos` = copy its place too (false where the places don't correspond). Locked: as is. */
function elementDesign(src: DeckElement, dst: DeckElement, pos: boolean): DeckElement {
  if (dst.lock) return dst;
  const out = { ...dst } as unknown as Rec;
  copyKeys(out, src as unknown as Rec, [...BASE_DESIGN.filter((k) => pos || k !== 'box'), ...KIND_DESIGN[dst.kind]]);
  // Text typed in a shape keeps its words and takes the style.
  if (dst.kind === 'shape' && src.kind === 'shape' && dst.text) {
    const text = { ...dst.text } as Rec;
    copyKeys(text, (src.text ?? {}) as Rec, ['style']);
    out.text = text;
  }
  return out as unknown as DeckElement;
}

function mergeNode(src: ContentNode | undefined, dst: ContentNode, pos: boolean): ContentNode {
  if (isElement(dst)) return isElement(src) && src.kind === dst.kind ? elementDesign(src, dst, pos) : dst;
  if (Array.isArray(dst)) {
    if (!Array.isArray(src) || !src.length) return dst;
    // Items match by place; extra ones take the last item's look but keep their own position.
    return dst.map((d, i) => (i < src.length ? mergeNode(src[i], d, pos) : mergeNode(src[src.length - 1], d, false)));
  }
  if (!isObj(dst)) return dst;
  const s = isObj(src) && !isElement(src) ? src : undefined;
  const out: Rec = {};
  for (const [k, v] of Object.entries(dst)) {
    if (k === FREE_KEY || CONTENT_DESIGN.has(k)) out[k] = v;
    else if (k === CARD_KEY || k === ITEM_BOX_KEY) {
      if (!s || (k === ITEM_BOX_KEY && !pos)) out[k] = v; // no counterpart: keep its own
    } else out[k] = mergeNode(s?.[k] as ContentNode | undefined, v as ContentNode, pos);
  }
  if (s) {
    const keys = [CARD_KEY, ...(pos ? [ITEM_BOX_KEY] : []), ...[...CONTENT_DESIGN].filter((k) => k in dst || k in s)];
    for (const k of keys) {
      if (s[k] === undefined) {
        if (k !== CARD_KEY && k !== ITEM_BOX_KEY) delete out[k];
      } else out[k] = clone(s[k]);
    }
  }
  return out as Content;
}

/**
 * `to` with `from`'s design: slide look, and for each element at the same path its place, size, style and effects.
 * `to` keeps its words, pictures, links, locked elements and free elements.
 */
export function applyDesign(from: Slide, to: Slide): Slide {
  const next = { ...to } as unknown as Rec;
  copyKeys(next, from as unknown as Rec, SLIDE_DESIGN);
  if (from.block === to.block) copyKeys(next, from as unknown as Rec, ['layout']);
  const merged = mergeNode(withDecor(from.content, from.block), withDecor(to.content, to.block), true) as Content;
  next.content = stripDecor(merged, to.block);
  return next as unknown as Slide;
}

/** Only the slide's own look (page, accent, style, scene, transition, cards): for slides with no counterpart. */
export function applySlideLook(from: Slide, to: Slide): Slide {
  const next = { ...to } as unknown as Rec;
  copyKeys(next, from as unknown as Rec, SLIDE_DESIGN);
  return next as unknown as Slide;
}

function designTree(node: ContentNode): unknown {
  if (isElement(node)) {
    const out: Rec = {};
    const keys = [...BASE_DESIGN, ...KIND_DESIGN[node.kind]];
    for (const k of keys) if ((node as unknown as Rec)[k] !== undefined) out[k] = (node as unknown as Rec)[k];
    if (node.kind === 'shape' && node.text?.style) out.textStyle = node.text.style;
    return out;
  }
  if (Array.isArray(node)) return node.map(designTree);
  if (!isObj(node)) return null;
  const out: Rec = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === FREE_KEY) continue;
    out[k] = k === CARD_KEY || k === ITEM_BOX_KEY || CONTENT_DESIGN.has(k) ? v : designTree(v as ContentNode);
  }
  return out;
}

/** A string that changes exactly when the slide's design does (not its words): spots a design edit. */
export function designKey(slide: Slide): string {
  const look: Rec = {};
  for (const k of [...SLIDE_DESIGN, 'layout'] as const) look[k] = slide[k];
  return JSON.stringify([look, designTree(withDecor(slide.content, slide.block))]);
}

/** Give `slides` (ids) the design of `from`. */
export function applyDesignTo(deck: Deck, from: Slide, ids: string[]): Deck {
  const set = new Set(ids);
  return { ...deck, slides: deck.slides.map((s) => (set.has(s.id) && s.id !== from.id ? applyDesign(from, s) : s)) };
}

// ---------- One change on every body slide ----------

/** Fields a change can carry from one free element to its likes; a logo or picture used on many slides too. */
const freeFields = (el: DeckElement): string[] => [...KIND_DESIGN[el.kind], 'hidden', 'show', 'anim', ...(el.kind === 'image' ? ['src'] : [])];
const freeList = (s: Pick<Slide, 'content'>): DeckElement[] => {
  const list = s.content[FREE_KEY];
  return Array.isArray(list) ? (list as unknown[]).filter((e): e is DeckElement => isElement(e as ContentNode)) : [];
};

/** What tells a free element apart from the others on its slide, apart from its design. */
const freeId = (el: DeckElement): string =>
  el.kind === 'text' ? `t:${el.role}:${el.value}` : el.kind === 'widget' ? `w:${el.name}` : el.kind === 'table' ? `tb:${el.rows[0]?.join('|')}` : `${el.kind}:${el.group ?? ''}`;

type FreeChange = { was: DeckElement; now: DeckElement; fields: string[]; styles: string[]; moved: boolean };

/** Free elements that look or sit differently now: pairs of the same element, earlier and now. */
function freeChanges(before: Slide, after: Slide): FreeChange[] {
  const [was, now] = [freeList(before), freeList(after)];
  const pairs: [DeckElement, DeckElement][] = [];
  if (was.length === now.length) was.forEach((w, i) => w.kind === now[i].kind && pairs.push([w, now[i]]));
  else {
    // Added or removed meanwhile: match by what they say, in order.
    const left = [...now];
    for (const w of was) {
      const i = left.findIndex((n) => freeId(n) === freeId(w));
      if (i >= 0) pairs.push([w, left.splice(i, 1)[0]]);
    }
  }
  return pairs.flatMap(([w, n]) => {
    if (w === n) return [];
    const [a, b] = [w as unknown as Rec, n as unknown as Rec];
    const fields = freeFields(w).filter((k) => k !== 'style' && !same(a[k], b[k]));
    const [sa, sb] = [((w as { style?: Rec }).style ?? {}) as Rec, ((n as { style?: Rec }).style ?? {}) as Rec];
    const styles = w.kind === 'text' ? [...new Set([...Object.keys(sa), ...Object.keys(sb)])].filter((k) => !same(sa[k], sb[k])) : [];
    const moved = !same(w.box, n.box);
    return fields.length || styles.length || moved ? [{ was: w, now: n, fields, styles, moved }] : [];
  });
}

const near = (a = 0, b = 0) => Math.abs(a - b) < 0.6;
/** Same place on the page (its top-left; a title may be wider on one page than on another). */
const samePlace = (a: DeckElement, b: DeckElement) => !!a.box && !!b.box && near(a.box.x, b.box.x) && near(a.box.y, b.box.y);

/** Whether `el` was the same kind of thing as `was` before it changed: a title like the title, a card like the card. */
function alike(was: DeckElement, el: DeckElement): boolean {
  if (was.kind !== el.kind || el.lock) return false;
  if (was.kind === 'text' && el.kind === 'text') {
    const look = (t: typeof was) => [t.role, t.style?.size, t.style?.weight, t.style?.font, t.style?.upper, t.style?.color];
    return same(look(was), look(el));
  }
  if (was.kind === 'image' && el.kind === 'image') return !!was.src && was.src === el.src;
  const keys = KIND_DESIGN[was.kind];
  return keys.length > 0 && keys.every((k) => same((was as unknown as Rec)[k], (el as unknown as Rec)[k]));
}

/** `to`'s free elements with the changes made to their likes: look, picture, and place when they were at the same spot. */
function carryFree(changes: FreeChange[], to: Slide): Slide {
  if (!changes.length || !Array.isArray(to.content[FREE_KEY])) return to;
  let any = false;
  const list = (to.content[FREE_KEY] as DeckElement[]).map((el) => {
    const c = changes.find((x) => alike(x.was, el) && (x.fields.length || x.styles.length || samePlace(x.was, el)));
    if (!c) return el;
    const out = { ...el } as unknown as Rec;
    const now = c.now as unknown as Rec;
    copyKeys(out, now, c.fields);
    if (c.styles.length) {
      const style = { ...((el as { style?: Rec }).style ?? {}) } as Rec;
      copyKeys(style, ((c.now as { style?: Rec }).style ?? {}) as Rec, c.styles);
      if (Object.keys(style).length) out.style = style;
      else delete out.style;
    }
    if (c.moved && samePlace(c.was, el)) {
      const box = { ...(el.box ?? {}) } as Rec;
      const [a, b] = [(c.was.box ?? {}) as Rec, (c.now.box ?? {}) as Rec];
      copyKeys(box, b, [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !same(a[k], b[k]) && (k !== 'w' || same(a.w, box.w))));
      out.box = box;
    }
    if (same(out, el)) return el;
    any = true;
    return out as unknown as DeckElement;
  });
  return any ? { ...to, content: { ...to.content, [FREE_KEY]: list as unknown as ContentNode } } : to;
}

/** Like `designKey`, with the free elements' look and place too (and the pictures they show). */
export function lookKey(slide: Slide): string {
  const free = freeList(slide).map((el) => {
    const o = el as unknown as Rec;
    return [el.kind, el.box, ...freeFields(el).map((k) => o[k])];
  });
  return `${designKey(slide)}${JSON.stringify(free)}`;
}

/** Texts every kind of body slide has in the same role: a style change on one means the same on another. */
const SHARED_TEXTS = ['title', 'subtitle', 'deco.footLabel', 'deco.footNum'];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * `to` with only what changed between `before` and `after` (the same slide, earlier and now), for slides of any
 * block: the slide look (page, accent, style, scene, transition, cards), the text style of the title, subtitle and
 * footer, and the footer's place and whether it shows. Free elements carry to their likes: a title styled like the title
 * that changed, a card like that card, the same logo. Everything else on `to` stays, since layouts differ.
 */
export function applyChange(before: Slide, after: Slide, to: Slide): Slide {
  const next = { ...to } as unknown as Rec;
  const [b, a] = [before as unknown as Rec, after as unknown as Rec];
  const look = SLIDE_DESIGN.filter((k) => !same(b[k], a[k]));
  // A custom page is two fields: the color alone means nothing on a slide with another page.
  if (look.includes('surfaceColor') && !look.includes('surface')) look.push('surface');
  copyKeys(next, a, look);
  const [was, now] = [withDecor(before.content, before.block), withDecor(after.content, after.block)];
  let content = withDecor(to.content, to.block);
  for (const path of SHARED_TEXTS) {
    const [x, y, dst] = [getAt(was, path), getAt(now, path), getAt(content, path)];
    if (!isElement(x) || !isElement(y) || !isElement(dst) || dst.lock) continue;
    if (x.kind !== 'text' || y.kind !== 'text' || dst.kind !== 'text') continue;
    const [sx, sy] = [(x.style ?? {}) as Rec, (y.style ?? {}) as Rec];
    const styles = [...new Set([...Object.keys(sx), ...Object.keys(sy)])].filter((k) => !same(sx[k], sy[k]));
    const [ex, ey] = [x as unknown as Rec, y as unknown as Rec];
    const fields = path.startsWith('deco.') ? ['box', 'hidden'].filter((k) => !same(ex[k], ey[k])) : [];
    if (!styles.length && !fields.length) continue;
    const el = { ...dst } as unknown as Rec;
    copyKeys(el, ey, fields);
    if (styles.length) {
      const style = { ...(dst.style ?? {}) } as Rec;
      copyKeys(style, sy, styles);
      if (Object.keys(style).length) el.style = style;
      else delete el.style;
    }
    content = setAt(content, path, el as unknown as DeckElement) as Content;
  }
  next.content = stripDecor(content, to.block);
  return carryFree(freeChanges(before, after), next as unknown as Slide);
}

/**
 * The deck's other body slides the change on a body slide would alter. Between pages drawn to exact places it works for
 * every type (section breaks with section breaks), since they have no other look-alikes.
 */
export function bodyChangeTargets(deck: Pick<Deck, 'slides'>, before: Slide, after: Slide): Slide[] {
  const type = slideType(after);
  if (type !== 'body' && !after.fixed) return [];
  return deck.slides.filter((s) => s.id !== after.id && slideType(s) === type && lookKey(applyChange(before, after, s)) !== lookKey(s));
}

// ---------- Templates ----------

/** A template's slide that stands for `slide`: same id, else the same block (k-th like k-th), else the same type. */
function counterpart(tpl: Deck, deck: Deck, slide: Slide): Slide | undefined {
  const byId = tpl.slides.find((t) => t.id === slide.id && t.block === slide.block);
  if (byId) return byId;
  const type = slideType(slide);
  const sameBlock = tpl.slides.filter((t) => t.block === slide.block && slideType(t) === type && !t.fixed);
  if (sameBlock.length) {
    const k = deck.slides.filter((s) => s.block === slide.block && slideType(s) === type).indexOf(slide);
    return sameBlock[Math.min(Math.max(k, 0), sameBlock.length - 1)];
  }
  if (type !== 'body') return tpl.slides.find((t) => slideType(t) === type);
  return undefined;
}

/** The look most of the template's body slides share: for body slides it has no counterpart for. */
function commonBodyLook(tpl: Deck): Slide | undefined {
  const body = tpl.slides.filter((s) => slideType(s) === 'body' && !s.hidden && (s.block !== 'blank' || s.fixed));
  const counts = new Map<string, { n: number; slide: Slide }>();
  for (const s of body) {
    const key = JSON.stringify(SLIDE_DESIGN.map((k) => s[k]));
    const c = counts.get(key);
    if (c) c.n++;
    else counts.set(key, { n: 1, slide: s });
  }
  return [...counts.values()].sort((a, b) => b.n - a.n)[0]?.slide;
}

/**
 * The deck with a template's design: the template's page theme, style layers, fonts, transitions and line art look,
 * and each slide styled like its counterpart in the template. The deck keeps its client, brand colors, words and pictures.
 */
export function applyTemplate(deck: Deck, tpl: Deck): Deck {
  const look = tpl.theme;
  // Custom scenes the template's slides use come along (by id; the deck's own stay).
  const used = new Set(tpl.slides.map((s) => (s.scene?.preset === 'custom' ? s.scene.custom : undefined)));
  const own = deck.theme.scenes ?? [];
  const scenes = [...own.filter((sc) => !used.has(sc.id)), ...(look.scenes ?? []).filter((sc) => used.has(sc.id))];
  const theme: Deck['theme'] = {
    ...deck.theme,
    base: look.base,
    layers: look.layers,
    defaultLayer: look.defaultLayer,
    transition: look.transition,
    fonts: look.fonts,
    artColors: look.artColors,
    skin: look.skin,
    scenes: scenes.length ? scenes : undefined,
  };
  const body = commonBodyLook(tpl);
  const slides = deck.slides.map((s) => {
    // A page drawn to exact places keeps its drawing (its colors, sizes and picture belong together).
    if (s.fixed) return s;
    const src = counterpart(tpl, deck, s);
    if (src) return applyDesign(src, s);
    return body ? applySlideLook(body, s) : s;
  });
  return { ...deck, theme, slides, templateId: tpl.id };
}

/** The template is a set of finished pages (Graphite, Line): a new deck takes the pages themselves, rewritten for the client. */
export const isPageTemplate = (tpl: Pick<Deck, 'slides'>) => tpl.slides.some((s) => s.fixed);

/** One slide per type (the first shown of each), for template cards: title, section break, body, closing. */
export function templatePreviews(tpl: Pick<Deck, 'slides'>): Slide[] {
  const out: Slide[] = [];
  for (const t of SLIDE_TYPES) {
    const pick = tpl.slides.find((s) => !s.hidden && slideType(s) === t.id && (t.id !== 'body' || s.block !== 'blank' || !!s.fixed));
    if (pick) out.push(pick);
  }
  return out;
}

/** A template in the library list: its summary and one slide per type to preview. */
export type TemplateSummary = DeckSummary & { previews: Slide[]; /** Finished pages, rewritten for each client (isPageTemplate). */ pages?: number };

export function templateSummary(tpl: Deck): TemplateSummary {
  const summary = deckSummary(tpl);
  return { ...summary, previews: templatePreviews(tpl), ...(isPageTemplate(tpl) ? { pages: tpl.slides.filter((s) => !s.hidden).length } : {}) };
}

/** Who may change a template: admins any; anyone else only their own drafts (not official ones). */
export function canEditTemplate(tpl: Pick<Deck, 'template' | 'createdById'>, me: { id?: string | null; admin: boolean }): boolean {
  if (me.admin) return true;
  if (tpl.template?.official) return false;
  return !tpl.createdById || tpl.createdById === me.id;
}

/** COdesign's starter templates (seeded by the API): always COdesign templates. Removing one only takes it off the lists
 * (`template.removed`), so an admin can bring it back; the first is what a deck starts from when no template is picked. */
export const STARTER_TEMPLATE_IDS = ['codesign-template', 'graphite-template', 'line-template'];
