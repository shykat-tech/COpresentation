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
import { deckSummary, isElement } from './utils';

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
export function isSimilar(a: Pick<Slide, 'block' | 'type'>, b: Pick<Slide, 'block' | 'type'>): boolean {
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
const SLIDE_DESIGN = ['style', 'surface', 'surfaceColor', 'accent', 'scene', 'transition', 'cards'] as const;

/** Element fields that are design, for every kind; `box` only where the places match. */
const BASE_DESIGN = ['box', 'hidden', 'show', 'anim'] as const;

const KIND_DESIGN: Record<DeckElement['kind'], readonly string[]> = {
  text: ['style'],
  image: ['frame', 'mockup', 'fx', 'mockupLook', 'flipX', 'flipY'],
  button: [],
  icon: [],
  lineart: ['colors', 'weight'],
  shape: ['shape', 'fill', 'stroke', 'strokeW', 'radius'],
  table: ['header', 'headCol', 'look', 'headFill', 'scale', 'align'],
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

// ---------- Templates ----------

/** A template's slide that stands for `slide`: same id, else the same block (k-th like k-th), else the same type. */
function counterpart(tpl: Deck, deck: Deck, slide: Slide): Slide | undefined {
  const byId = tpl.slides.find((t) => t.id === slide.id && t.block === slide.block);
  if (byId) return byId;
  const type = slideType(slide);
  const sameBlock = tpl.slides.filter((t) => t.block === slide.block && slideType(t) === type);
  if (sameBlock.length) {
    const k = deck.slides.filter((s) => s.block === slide.block && slideType(s) === type).indexOf(slide);
    return sameBlock[Math.min(Math.max(k, 0), sameBlock.length - 1)];
  }
  if (type !== 'body') return tpl.slides.find((t) => slideType(t) === type);
  return undefined;
}

/** The look most of the template's body slides share: for body slides it has no counterpart for. */
function commonBodyLook(tpl: Deck): Slide | undefined {
  const body = tpl.slides.filter((s) => slideType(s) === 'body' && !s.hidden && s.block !== 'blank');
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
    const src = counterpart(tpl, deck, s);
    if (src) return applyDesign(src, s);
    return body ? applySlideLook(body, s) : s;
  });
  return { ...deck, theme, slides, templateId: tpl.id };
}

/** One slide per type (the first shown of each), for template cards: title, section break, body, closing. */
export function templatePreviews(tpl: Pick<Deck, 'slides'>): Slide[] {
  const out: Slide[] = [];
  for (const t of SLIDE_TYPES) {
    const pick = tpl.slides.find((s) => !s.hidden && slideType(s) === t.id && (t.id !== 'body' || s.block !== 'blank'));
    if (pick) out.push(pick);
  }
  return out;
}

/** A template in the library list: its summary and one slide per type to preview. */
export type TemplateSummary = DeckSummary & { previews: Slide[] };

export function templateSummary(tpl: Deck): TemplateSummary {
  const summary = deckSummary(tpl);
  return { ...summary, previews: templatePreviews(tpl) };
}

/** Who may change a template: admins any; anyone else only their own drafts (not official ones). */
export function canEditTemplate(tpl: Pick<Deck, 'template' | 'createdById'>, me: { id?: string | null; admin: boolean }): boolean {
  if (me.admin) return true;
  if (tpl.template?.official) return false;
  return !tpl.createdById || tpl.createdById === me.id;
}

/** COdesign's starter templates (seeded by the API): always COdesign templates, never deleted. */
export const STARTER_TEMPLATE_IDS = ['codesign-template', 'graphite-template', 'line-template'];
