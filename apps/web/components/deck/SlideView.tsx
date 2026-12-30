'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import {
  stripDecor,
  withDecor,
  CARD_KEY,
  DEFAULT_SCENE,
  FREE_KEY,
  ITEM_BOX_KEY,
  duplicateItem,
  getAt,
  isElement,
  walkElements,
  slideType,
  slideTypeLabel,
  itemLevels,
  keepMeta,
  flipped,
  groupMembers,
  setGroup,
  cleanBox,
  moveItem,
  removeItem,
  resolveLayer,
  retarget,
  sceneOf,
  setAt,
  slideSteps,
  styleAllText,
  appendItem,
  withBox,
  type CardStyle,
  type Content,
  type ContentNode,
  type Deck,
  type DeckElement,
  type ElementBox,
  type ElementLock,
  type ImageElement,
  type ShapeElement,
  type SceneSettings,
  type Slide,
  type TextElement,
  type TextStyle,
  deckPalette,
} from '@pm-deck/shared';
import { api } from '@/lib/api';
import { BLOCKS } from './blocks';
import { SlideContext, type SlideCtx } from './context';
import { EditBar, itemName, lookOf } from './EditBar';
import { freeIndex, removedBy, removedItems, type Removed } from './editor/takeBack';
import { AskAI, type DeckAsk } from './AskAI';
import {
  addFree,
  aiContext,
  aiError,
  answerPatch,
  applyAnswer,
  askable,
  buildId,
  buildingDoc,
  endBuild,
  isStaleBuild,
  pxSize,
  slideSettings,
  startBuild,
} from '@/lib/askAi';
import { cls, FreeLayer, T } from './elements';
import { cardVars } from './cards';
import { newFreeElement, type InsertKind } from './insert';
import { FixedFit, SlidePictureLayer } from './FixedPage';
import { ImmersiveBackdrop } from './ImmersiveBackdrop';
import { backdropProps, slideTheme } from './theme';
import { CutProgress, type CutWork } from './CutProgress';
import { notify } from '@/lib/dialog';
import { CropOverlay, DEFAULT_CROP, cleanCrop } from './CropOverlay';
import type { ArtSelection } from './LineArtPanel';
import { layoutOf } from './layouts';
import { BOX_MIN_WIDTH, findNode, Transformer, type TransformerApi } from './Transformer';
import { Rulers, useRulers } from './Rulers';
import { CanvasMenu, type MenuEntry } from './CanvasMenu';
import { prepareImage } from '@/lib/images';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Crop,
  EyeOff,
  Group,
  ImagePlus,
  Lock,
  MoveDown,
  MoveUp,
  Paintbrush,
  PaintBucket,
  Redo2,
  Ruler,
  Scissors,
  Trash2,
  Type,
  Undo2,
  Ungroup,
  Unlock,
  Wallpaper,
} from 'lucide-react';

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

/** The caret position under a point, if it falls inside `node`. */
function caretAt(node: HTMLElement, point: { x: number; y: number }): { n: Node; o: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  if (doc.caretPositionFromPoint) {
    const pos = doc.caretPositionFromPoint(point.x, point.y);
    return pos && node.contains(pos.offsetNode) ? { n: pos.offsetNode, o: pos.offset } : null;
  }
  const r = document.caretRangeFromPoint?.(point.x, point.y);
  return r && node.contains(r.startContainer) ? { n: r.startContainer, o: r.startOffset } : null;
}

/** Text-node position <-> character offset in the element's whole text. */
function charOffset(node: HTMLElement, n: Node, o: number): number {
  const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  let total = 0;
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    if (t === n) return total + o;
    total += t.textContent?.length ?? 0;
  }
  return total;
}
function nodeAt(node: HTMLElement, offset: number): { n: Node; o: number } | null {
  const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  let last: Node | null = null;
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    const len = t.textContent?.length ?? 0;
    if (offset <= len) return { n: t, o: offset };
    offset -= len;
    last = t;
  }
  return last ? { n: last, o: last.textContent?.length ?? 0 } : null;
}

/** Where typing starts: a character range of the element's text (a word, or a caret when a === b). */
type TypeSpot = { a: number; b: number };

/**
 * The word under a point, read right away (at the double-click): starting to type changes the edit bar, which can
 * re-scale the slide and move the text, so the pointer's coordinates are only right at that moment.
 */
function spotAt(node: HTMLElement, point: { x: number; y: number }): TypeSpot | null {
  // The selection frame lies over the element: let the hit test reach the text under it.
  const frames = Array.from(document.querySelectorAll<HTMLElement>('.xf-box, .xf'));
  const before = frames.map((f) => f.style.pointerEvents);
  frames.forEach((f) => (f.style.pointerEvents = 'none'));
  const at = caretAt(node, point);
  frames.forEach((f, i) => (f.style.pointerEvents = before[i]));
  if (!at) return null;
  if (at.n.nodeType !== Node.TEXT_NODE) {
    const o = charOffset(node, at.n, 0);
    return { a: o, b: o };
  }
  // Expand to the word around the caret (letters, digits, apostrophes, hyphens).
  const text = at.n.textContent ?? '';
  let a = at.o;
  let b = at.o;
  const isWord = (ch: string | undefined) => !!ch && /[\p{L}\p{N}'’-]/u.test(ch);
  while (a > 0 && isWord(text[a - 1])) a--;
  while (b < text.length && isWord(text[b])) b++;
  const base = charOffset(node, at.n, 0);
  return { a: base + a, b: base + b };
}

/**
 * Start typing: the word under the double-click is selected (Canva / Figma), else the caret goes to the end.
 * Waits until the element really is editable: focusing it a frame too early let the browser drop the caret at
 * the start once React switched contentEditable on (worse on formatted text, which takes longer to render).
 */
function placeCaret(find: () => HTMLElement | null, spot?: TypeSpot | null, tries = 12) {
  const node = find();
  if (!node || (!node.isContentEditable && tries > 0)) {
    if (tries > 0) requestAnimationFrame(() => placeCaret(find, spot, tries - 1));
    return;
  }
  const sel = window.getSelection();
  // The pointer already made a selection inside the text (a drag): keep it.
  if (sel && !sel.isCollapsed && node.contains(sel.anchorNode) && document.activeElement === node) return;
  if (!sel) return;
  const want = applyCaret(node, sel, spot);
  // Hold it: a re-render, a save or the browser's own focus handling can still drop the caret at the start of the
  // text for a few frames after typing starts. Put it back until the person types, clicks or the text goes away.
  let stop = false;
  const end = () => {
    stop = true;
    window.removeEventListener('pointerdown', end, true);
    window.removeEventListener('keydown', end, true);
  };
  window.addEventListener('pointerdown', end, true);
  window.addEventListener('keydown', end, true);
  let frames = 20;
  const hold = () => {
    if (stop) return;
    const now = find();
    if (!now || !now.isContentEditable || frames-- <= 0) return end();
    const s = window.getSelection();
    const at = s && s.rangeCount && now.contains(s.anchorNode) && now.contains(s.focusNode)
      ? [charOffset(now, s.anchorNode!, s.anchorOffset), charOffset(now, s.focusNode!, s.focusOffset)]
      : null;
    if (s && (document.activeElement !== now || !at || at[0] !== want.a || at[1] !== want.b)) applyCaret(now, s, spot);
    requestAnimationFrame(hold);
  };
  requestAnimationFrame(hold);
}

/** Focus the text and select the spot (a word, or a caret); no spot = caret at the end. Returns the char range. */
function applyCaret(node: HTMLElement, sel: Selection, spot?: TypeSpot | null): TypeSpot {
  if (document.activeElement !== node) node.focus({ preventScroll: true });
  const range = document.createRange();
  const from = spot && nodeAt(node, spot.a);
  const to = spot && nodeAt(node, spot.b);
  if (from && to) {
    range.setStart(from.n, from.o);
    range.setEnd(to.n, to.o);
  } else {
    range.selectNodeContents(node);
    range.collapse(false);
  }
  sel.removeAllRanges();
  sel.addRange(range);
  const len = node.textContent?.length ?? 0;
  return from && to ? { a: spot!.a, b: spot!.b } : { a: len, b: len };
}

export interface SlideViewProps {
  deck: Deck;
  slide: Slide;
  visible: Slide[];
  editable: boolean;
  number: number;
  /** Autosave: called shortly after edits (and on flush) with the slide's new content. */
  onCommit?: (slideId: string, content: Content) => void;
  /** Receives a function that saves pending edits right away (before switching slides, presenting…). */
  flushRef?: { current: (() => void) | null };
  goTo: (slideId: string) => void;
  /** Called when the slide has edits that are not saved yet (for the "Saving…" status). */
  onPending?: () => void;
  /** Thumbnail: static backdrop, no WebGL. */
  still?: boolean;
  /** Presenting: the live background is drawn by the stage behind the slide (one that keeps running). */
  sceneOutside?: boolean;
  /** Presenting with animations: click steps revealed so far (unset = no animations, everything shown). */
  step?: number;
  /** The person editing is an admin (may set and change brand locks). */
  isAdmin?: boolean;
  /** "Apply to all in the deck": the editor runs this over every slide's content. */
  onApplyDeck?: (fn: (content: Content) => Content) => void;
  /** Background selected and moved, resized or recolored on the slide: saves the slide's scene. */
  onScene?: (scene: SceneSettings) => void;
  /** The selected line art (null when none): the right panel shows its options. */
  onArtSelect?: (sel: ArtSelection | null) => void;
  /** Show the line-art options in the right panel. */
  onShowArt?: () => void;
  /** The slide's background got selected on the canvas (the editor brings its settings forward). */
  onBackgroundSelect?: () => void;
  /** Ask AI changed the slide's settings (page, style, scene…); `before` = the slide as it was, for Undo. */
  onAiPatch?: (patch: Partial<Slide>, before: Slide) => void;
  /** Something was deleted on this slide: offer an undo. `here` takes it back while the slide is still open (false = it isn't). Returns a function that closes the offer. */
  onRemoved?: (removed: Removed, here: () => boolean) => () => void;
  /** Ask AI beyond this slide: the slides picked in the filmstrip, or the whole deck. */
  deckAi?: DeckAsk;
  /** The right panel's slot for the selection's settings (null while it is closed). */
  panelSlot?: HTMLElement | null;
  /** Where the canvas tools go (the middle of the top bar). */
  toolSlot?: HTMLElement | null;
  /** Show the selection's settings in the right panel (the floating bar's panel button). */
  onMoreSettings?: () => void;
}

/** What the edit bar shows while the slide's background scene is selected. */
export interface BackgroundActions {
  zoom: number;
  moved: boolean;
  color?: string;
  setZoom: (zoom: number) => void;
  reset: () => void;
  setColor: (color: string | undefined) => void;
}

const ZOOM_MIN = 0.3;
const ZOOM_MAX = 3;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A whole card / item (an object in a content array, drawn by the block with `cardProps`). */
function isItemPath(content: Content, path: string | null): path is string {
  if (!path) return false;
  const n = getAt(content, path);
  return (
    !!n && typeof n === 'object' && !Array.isArray(n) && !isElement(n) && itemLevels(content, path)[0]?.path === path
  );
}
/** A card framed like a shape (corner and side handles: width and height), its box kept on the item. */
const itemTarget = (item: Content): DeckElement =>
  ({ kind: 'shape', shape: 'rect', fill: '', box: item[ITEM_BOX_KEY] as ElementBox | undefined }) as DeckElement;
/** The card container under a pointer, when the pointer is on the card itself (not on a text or picture in it). */
const itemUnder = (t: EventTarget | null) => {
  const n = t instanceof Element ? t.closest('[data-path]') : null;
  return n?.hasAttribute('data-item') ? n.getAttribute('data-path') : null;
};

/** A click that landed on the slide itself, not on one of its elements or the editing chrome. */
const onEmpty = (t: EventTarget | null) =>
  t instanceof Element && !t.closest('[data-path], .xf, .crop-overlay, .el-link, button, input, select, textarea, a');

/** Copied style (Ctrl+Alt+C), kept while moving between slides. */
let styleClip:
  | { kind: 'text'; style?: TextStyle }
  | { kind: 'image'; fx?: import('@pm-deck/shared').ImageFx }
  | { kind: 'shape'; fill: string; stroke?: string; strokeW?: number; radius?: number }
  | null = null;

/**
 * Copied elements or card (Ctrl+C / Ctrl+X), kept while moving between slides and decks. Elements paste as free
 * elements where they were on their slide; a card pastes into a slide with the same kind of cards.
 */
type ElementClip =
  | {
      kind: 'elements';
      items: { el: DeckElement; box: ElementBox }[];
      from: string;
      text: string;
      /** Pastes so far per slide, so each next copy shows a little lower right. */
      pasted: Record<string, number>;
    }
  | { kind: 'item'; array: string; item: Content; from: string; text: string };
let elementClip: ElementClip | null = null;
const CLIP_MIME = 'application/x-copresentation';
/** Plain text of copied things, for pasting outside the app. */
function clipText(nodes: ContentNode[]): string {
  return nodes.flatMap((n) => slideText(n)).join('\n');
}

export type AlignKind = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';

/** Everything the edit bar can do beyond changing the selected element itself. */
export interface EditActions {
  /** Arrays the element sits in (cards, steps…), innermost first. */
  items: ReturnType<typeof itemLevels>;
  item: (level: number, op: 'duplicate' | 'remove' | 'up' | 'down') => void;
  /** The item's own card look (when the slide draws that item as a card). */
  card: { path: string; style?: CardStyle } | null;
  setCard: (style: CardStyle | undefined) => void;
  /** The selection is a free element (Insert menu). */
  free: boolean;
  duplicateFree: () => void;
  removeFree: () => void;
  insert: (kind: InsertKind, at?: { x: number; y: number }, patch?: Partial<DeckElement>) => void;
  /** Background removal on a picture: progress and the reveal drawn over it (null = finished). */
  work: (work: CutWork | null) => void;
  /** Replace the element at a path (not necessarily the selected one), as one undo step. */
  setElementAt: (path: string, el: DeckElement) => void;
  setHidden: (hidden: boolean) => void;
  setLock: (lock: ElementLock | undefined) => void;
  isAdmin: boolean;
  multi: string[];
  align: (kind: AlignKind) => void;
  distribute: (axis: 'h' | 'v') => void;
  copyStyle: () => void;
  pasteStyle: (() => void) | null;
  applySlide: (() => void) | null;
  applyDeck: (() => void) | null;
  slideIds: { id: string; label: string; n: number }[];
  /** Click number a new "on click" animation gets. */
  nextStep: number;
  /** Copy / cut the selection, paste what was copied (on this or any other slide). */
  copy: () => void;
  cut: () => void;
  paste: (() => void) | null;
  /** The selected shape holds a picture: take it out as its own picture, on top of the shape. */
  unclip?: () => void;
  /**
   * Opacity (0.05–1) of everything selected: elements and cards, Shift-clicked ones too. `live` = while dragging a
   * slider (no undo step; the gesture's first call, without `live`, takes one).
   */
  opacity: (value: number, live?: boolean) => void;
  /** Every element on the slide, front first (Layers list). */
  layers: LayerRow[];
  /** Select an element from the Layers list (additive = add it to the selection). */
  selectLayer: (path: string, additive?: boolean) => void;
  /** Layer order: to the front / back, or one step. */
  layerZ: (path: string, to: 'front' | 'back' | 'up' | 'down') => void;
  /** Restack to this order (front first, every layer's path): the Layers list's drag and drop. */
  layerOrder: (paths: string[]) => void;
  /** Switch an element off / on, or lock / unlock it, from the Layers list. */
  layerToggle: (path: string, what: 'hidden' | 'lock') => void;
  /** The selection is one whole group. */
  grouped: boolean;
  /** Group everything selected (Ctrl+G) / take the selection's group apart (Ctrl+Shift+G). */
  makeGroup: () => void;
  ungroup: () => void;
}

export interface LayerRow {
  path: string;
  kind: DeckElement['kind'];
  label: string;
  hidden: boolean;
  locked: boolean;
  /** Brand lock (only admins change it). */
  admin: boolean;
  group?: string;
  free: boolean;
  deco: boolean;
}

/** A short name for an element in the Layers list. */
function layerLabel(el: DeckElement, path: string): string {
  const short = (t: string) => (t.length > 34 ? `${t.slice(0, 32).trim()}…` : t) || 'Empty text';
  switch (el.kind) {
    case 'text':
      if (el.value.trim() === '{n}') return 'Slide number';
      return short(el.value.replace(/\{client\}/g, 'Client').replace(/\{(\w+)\}/g, '$1').replace(/\s+/g, ' ').trim());
    case 'button':
      return `Button · ${short(el.label)}`;
    case 'image':
      return el.qr ? 'QR code' : el.alt ? `Picture · ${short(el.alt)}` : path.startsWith('deco.') ? 'Logo' : 'Picture';
    case 'shape':
      return el.text?.value ? `Shape · ${short(el.text.value)}` : `Shape · ${el.shape}`;
    case 'icon':
      return `Icon · ${el.name}`;
    default:
      return path.split('.').pop() ?? 'Element';
  }
}

/** Edits are saved this long after the last change. */
const AUTOSAVE_MS = 500;

/** Plain-text summary of a slide, sent to the AI as context. */
function slideText(node: ContentNode, out: string[] = []): string[] {
  if (isElement(node)) {
    if (node.kind === 'text') out.push((node as TextElement).value);
  } else if (Array.isArray(node)) node.forEach((n) => slideText(n, out));
  else if (node && typeof node === 'object') Object.values(node).forEach((n) => slideText(n, out));
  return out;
}

const DELETED: Record<DeckElement['kind'], string> = {
  text: 'text',
  image: 'picture',
  button: 'button',
  icon: 'icon',
  lineart: 'line art',
  shape: 'shape',
  table: 'table',
  chart: 'chart',
  embed: 'embed',
  widget: 'interactive element',
};
const deletedText = (els: unknown[]) => (els.length === 1 && isElement(els[0]) ? `Deleted the ${DELETED[els[0].kind]}` : `Deleted ${els.length} elements`);

export function SlideView({
  deck,
  slide,
  visible,
  editable,
  number,
  onCommit,
  onPending,
  flushRef,
  goTo,
  still,
  sceneOutside,
  step,
  isAdmin = false,
  onApplyDeck,
  onScene,
  onArtSelect,
  onShowArt,
  panelSlot,
  toolSlot,
  onMoreSettings,
  onBackgroundSelect,
  onAiPatch,
  onRemoved,
  deckAi,
}: SlideViewProps) {
  // The editable slide keeps a local working copy (fast while dragging) that autosaves into the deck.
  // The copy includes the template's decorations (logo, rules, labels, footer: decor.ts); only the ones
  // a PM changed are saved.
  const [draft, setDraft] = useState<Content>(() => withDecor(slide.content, slide.block));
  const draftRef = useRef<Content>(draft);
  /** Last content handed to the deck (or received from it), as stored. */
  const savedRef = useRef<Content>(slide.content);
  /** The working copy that matches savedRef. */
  const savedDraftRef = useRef<Content>(draft);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  const [selected, setSelected] = useState<string | null>(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  /** Shift-selected elements besides `selected`. */
  const [multi, setMulti] = useState<string[]>([]);
  const [, setClipTick] = useState(0);
  const [editingPath, setEditingPath] = useState<string | null>(null);
  /** Image being cropped (crop mode). */
  const [cropping, setCropping] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The element Ask AI is rewriting (glows while it works), and the one it just finished (a short afterglow). */
  const [ai, setAi] = useState<{ paths: string[]; done: boolean } | null>(null);
  /** Background removal running on a picture (progress, then the reveal). */
  const [cutWork, setCutWork] = useState<CutWork | null>(null);
  /** Ask AI is working on the whole slide (the slide glows). */
  const [aiSlide, setAiSlide] = useState(false);
  const aiTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (aiTimer.current && clearTimeout(aiTimer.current)), []);
  const slideRef = useRef<HTMLElement>(null);
  const xfRef = useRef<TransformerApi>(null);
  /** Undo / redo stacks of content states. */
  const past = useRef<Content[]>([]);
  const future = useRef<Content[]>([]);
  const [, setHistoryTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  /** Rulers + guides (Shift+R), per deck, remembered in this browser. */
  const rulers = useRulers(deck.id);
  const showRulers = editable && rulers.on;
  useEffect(() => {
    if (!editable) return;
    const onKey = (e: KeyboardEvent) => {
      if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== 'r') return;
      if (isTyping(e.target) || isTyping(document.activeElement)) return;
      e.preventDefault();
      rulers.toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editable, rulers.toggle]);

  const shownContent = useMemo(() => withDecor(slide.content, slide.block), [slide.content, slide.block]);
  const content = editable ? draft : shownContent;
  const layer = resolveLayer(deck, slide);
  const theme = useMemo(() => slideTheme(deck, slide), [deck, slide]);
  const sceneBase = useMemo(() => backdropProps(deck, slide, theme), [deck, slide, theme]);
  /** The background scene is selected (click on an empty part of an Immersive slide). */
  const [bgSel, setBgSel] = useState(false);
  const bgSelRef = useRef(bgSel);
  bgSelRef.current = bgSel;
  /** Scene placement while it is being dragged (saved on release). */
  const [liveScene, setLiveScene] = useState<{ x: number; y: number } | null>(null);
  const scene = sceneBase && liveScene ? { ...sceneBase, ...liveScene } : sceneBase;
  const sceneSettings: SceneSettings = { ...DEFAULT_SCENE, ...(typeof slide.scene === 'object' ? slide.scene : {}) };
  const sceneRef = useRef(sceneSettings);
  sceneRef.current = sceneSettings;
  const canBg = editable && !!sceneBase && !!onScene;
  const onBgSelectRef = useRef(onBackgroundSelect);
  onBgSelectRef.current = onBackgroundSelect;
  useEffect(() => {
    if (bgSel && canBg) onBgSelectRef.current?.();
  }, [bgSel, canBg]);

  const flush = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (draftRef.current === savedDraftRef.current) return;
    savedDraftRef.current = draftRef.current;
    savedRef.current = stripDecor(draftRef.current, slide.block);
    onCommitRef.current?.(slide.id, savedRef.current);
  }, [slide.id, slide.block]);

  // Autosave after a pause in editing (a drag keeps resetting the timer, so it saves once, at the end).
  const onPendingRef = useRef(onPending);
  onPendingRef.current = onPending;
  useEffect(() => {
    if (!editable || draft === savedDraftRef.current) return;
    onPendingRef.current?.();
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, AUTOSAVE_MS);
  }, [draft, editable, flush]);

  // Save anything pending when the slide closes; let the editor save on demand.
  useEffect(() => {
    if (!editable) return;
    if (flushRef) flushRef.current = flush;
    return () => {
      flush();
      if (flushRef?.current === flush) flushRef.current = null;
    };
  }, [editable, flush, flushRef]);

  // The deck changed this slide from outside (version restore…): start over from it.
  useEffect(() => {
    if (slide.content === savedRef.current) return;
    savedRef.current = slide.content;
    const next = withDecor(slide.content, slide.block);
    savedDraftRef.current = next;
    draftRef.current = next;
    setDraft(next);
    past.current = [];
    future.current = [];
    setHistoryTick((n) => n + 1);
  }, [slide.content]);

  /** Remember the current state so the next change can be undone. */
  const snapshot = useCallback(() => {
    past.current.push(draftRef.current);
    if (past.current.length > 100) past.current.shift();
    future.current = [];
    setHistoryTick((n) => n + 1);
  }, []);

  /** Undo offers still on screen for deletes on this slide. */
  const offers = useRef<{ stale: Removed['stale']; close: () => void }[]>([]);
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  const onRemovedRef = useRef(onRemoved);
  onRemovedRef.current = onRemoved;
  const quiet = useRef(false);
  const offerUndo = useCallback((r: Removed | null) => {
    if (!r || quiet.current) return;
    const close = onRemovedRef.current?.(r, () => {
      if (!live.current) return false;
      replaceRef.current(r.restore(draftRef.current));
      return true;
    });
    if (close) offers.current.push({ stale: r.stale, close });
  }, []);
  // Ctrl+Z (or anything else) brought it back already: its Undo goes.
  useEffect(() => {
    offers.current = offers.current.filter((o) => {
      if (!o.stale(draft)) return true;
      o.close();
      return false;
    });
  }, [draft]);

  /** Write into the working copy. Transient writes (live dragging) don't add an undo step; the gesture took one at its start. */
  const update = useCallback(
    (path: string, value: ContentNode, transient = false) => {
      if (!transient) {
        snapshot();
        offerUndo(removedBy(draftRef.current, path, value, (a) => (a === 'items' && slide.block === 'awards' ? 'award' : itemName(a).toLowerCase())));
      }
      const next = setAt(draftRef.current, path, value);
      draftRef.current = next;
      setDraft(next);
      setError(null);
    },
    [snapshot, offerUndo, slide.block],
  );

  /** Replace the whole working copy (item and free-element operations) as one undo step. */
  const replace = useCallback(
    (next: Content) => {
      if (next === draftRef.current) return;
      snapshot();
      draftRef.current = next;
      setDraft(next);
      setError(null);
    },
    [snapshot],
  );

  const replaceRef = useRef(replace);
  replaceRef.current = replace;

  /** Opacity of the selection (elements and whole cards), one undo step per gesture; see EditActions.opacity. */
  const setOpacity = (value: number, live = false) => {
    const v = Math.min(1, Math.max(0.05, value));
    const paths = [selectedRef.current, ...multiRef.current].filter((p): p is string => !!p);
    if (!paths.length) return;
    let next = draftRef.current;
    for (const path of paths) {
      const node = getAt(next, path);
      if (isElement(node)) {
        if (node.lock && !(node.lock === 'admin' && isAdmin)) continue;
        next = setAt(next, path, withBox(node, { ...node.box, opacity: v }));
      } else if (node && typeof node === 'object' && !Array.isArray(node)) {
        // A whole card: its own box (`_box`).
        const item = { ...(node as Content) };
        const clean = cleanBox({ ...((item[ITEM_BOX_KEY] as ElementBox | undefined) ?? {}), opacity: v });
        if (clean) item[ITEM_BOX_KEY] = clean as unknown as ContentNode;
        else delete item[ITEM_BOX_KEY];
        next = setAt(next, path, item);
      }
    }
    if (next === draftRef.current) return;
    if (!live) snapshot();
    draftRef.current = next;
    setDraft(next);
  };

  const travel = useCallback((from: typeof past, to: typeof past) => {
    if (!from.current.length) return;
    to.current.push(draftRef.current);
    const state = from.current.pop()!;
    draftRef.current = state;
    setDraft(state);
    setEditingPath(null);
    setHistoryTick((n) => n + 1);
  }, []);
  const undo = useCallback(() => travel(past, future), [travel]);
  const redo = useCallback(() => travel(future, past), [travel]);

  const startTyping = useCallback((path: string | null, point?: { x: number; y: number }) => {
    // Tables: type into one cell (the one under the double-click, or a given `table.rows.r.c`).
    const cellPath = path?.match(/^(.*)\.rows\.(\d+)\.(\d+)$/);
    const tablePath = cellPath ? cellPath[1] : path;
    const table = tablePath ? getAt(draftRef.current, tablePath) : null;
    if (tablePath && isElement(table) && table.kind === 'table') {
      let cell = cellPath ? `${cellPath[2]}.${cellPath[3]}` : null;
      if (!cell && point) {
        const frames = Array.from(document.querySelectorAll<HTMLElement>('.xf-box, .xf'));
        const before = frames.map((f) => f.style.pointerEvents);
        frames.forEach((f) => (f.style.pointerEvents = 'none'));
        const hit = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('[data-cell]');
        frames.forEach((f, i) => (f.style.pointerEvents = before[i]));
        cell = hit?.dataset.cell ?? null;
      }
      if (!cell) return;
      const target = `${tablePath}.rows.${cell}`;
      setSelected(tablePath);
      setBgSel(false);
      setEditingPath(target);
      requestAnimationFrame(() => {
        const node = slideRef.current?.querySelector<HTMLElement>(
          `[data-table="${CSS.escape(tablePath)}"] [data-cell="${cell}"]`,
        );
        if (!node) return;
        node.focus();
        const range = document.createRange();
        range.selectNodeContents(node);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      });
      return;
    }
    // Interactive HTML: "typing" = trying it in place (the frame lets clicks through to it).
    const own = path ? getAt(draftRef.current, path) : null;
    if (path && isElement(own) && own.kind === 'widget') {
      setSelected(path);
      setBgSel(false);
      setEditingPath(path);
      return;
    }
    // Typing into a shape: its text is made on the first double-click, the shape stays selected.
    const owner = path?.endsWith('.text') ? path.slice(0, -5) : null;
    const shape = owner ? getAt(draftRef.current, owner) : null;
    const inShape = isElement(shape) && shape.kind === 'shape';
    if (path && inShape && !shape.text) {
      past.current.push(draftRef.current);
      future.current = [];
      const next = setAt(draftRef.current, path, { kind: 'text', role: 'body', value: '' });
      draftRef.current = next;
      setDraft(next);
    }
    // Read the word under the pointer now, before the re-render can move the text.
    const now = point && slideRef.current ? findNode(slideRef.current, path ?? '') : null;
    const spot = now && point ? spotAt(now, point) : null;
    setEditingPath(path);
    if (!path) return;
    setSelected(inShape ? owner : path);
    setBgSel(false);
    requestAnimationFrame(() => placeCaret(() => (slideRef.current ? findNode(slideRef.current, path) : null), spot));
  }, []);

  const ctx: SlideCtx = {
    deck,
    slide,
    content,
    layer,
    editable,
    visible,
    selectedPath: editable ? selected : null,
    multi: editable ? multi : [],
    select: (path, additive) => {
      if (additive && path && selected && path !== selected) {
        setMulti((m) => (m.includes(path) ? m.filter((x) => x !== path) : [...m, path]));
        setEditingPath(null);
        return;
      }
      if (additive && path && path === selected && multi.length) {
        // Shift-click the main one again: drop it, the next one leads.
        setSelected(multi[0]);
        setMulti(multi.slice(1));
        return;
      }
      setSelected(path);
      if (path) setBgSel(false);
      // A grouped element brings its whole group along.
      const members = path ? groupMembers(draftRef.current, path) : [];
      if (members.length > 1) setMulti(members.filter((p) => p !== path));
      else if (!path || !multi.includes(path)) setMulti([]);
      if (path !== editingPath) setEditingPath(null);
      setError(null);
    },
    animate: !editable && !still && step !== undefined,
    step: step ?? Number.POSITIVE_INFINITY,
    update,
    editingPath: editable ? editingPath : null,
    setEditing: startTyping,
    grab: (e, path) => xfRef.current?.start('move', e, path),
    get: <T extends ContentNode = DeckElement>(path: string) => getAt(content, path) as T | undefined,
    vars: { client: deck.client.name, n: number },
    ai: editable ? ai : null,
    goTo,
    still: !!still,
  };

  const selectedEl = selected ? (getAt(content, selected) as ContentNode) : null;
  const element = isElement(selectedEl) ? selectedEl : null;
  /** A whole card is selected (moved / resized as one). */
  const selectedItem = editable && !element && isItemPath(content, selected) ? (selectedEl as Content) : null;
  const itemEl = selectedItem ? itemTarget(selectedItem) : null;
  /** Write a card's box (live while dragging, or as one undo step). */
  const setItemBox = useCallback(
    (path: string, box: ElementBox | undefined, transient = false) => {
      const item = getAt(draftRef.current, path) as Content | undefined;
      if (!item) return;
      const next = { ...item };
      const clean = cleanBox(box);
      if (clean) next[ITEM_BOX_KEY] = clean as unknown as ContentNode;
      else delete next[ITEM_BOX_KEY];
      update(path, next, transient);
    },
    [update],
  );
  const elementRef = useRef(element);
  elementRef.current = element;
  const multiRef = useRef(multi);
  multiRef.current = multi;
  // Crop mode ends when the selection moves on.
  useEffect(() => {
    if (cropping && cropping !== selected) setCropping(null);
  }, [cropping, selected]);
  const croppingEl = cropping && element?.kind === 'image' && element.src && cropping === selected ? element : null;

  const croppingRef = useRef(cropping);
  croppingRef.current = cropping;

  // ---------- items, free elements, locks, styles ----------

  const levels = useMemo(() => (selected && editable ? itemLevels(draft, selected) : []), [draft, selected, editable]);
  const isFree = !!selected && selected.startsWith(`${FREE_KEY}.`) && selected.split('.').length === 2;
  const elementLocked = !!element?.lock && !(element.lock === 'admin' && isAdmin);
  // A selected line drawing: the right panel shows its options (each change = one undo step).
  const updateRef = useRef(update);
  updateRef.current = update;
  const onArtSelectRef = useRef(onArtSelect);
  onArtSelectRef.current = onArtSelect;
  const artEl = editable && element?.kind === 'lineart' && !elementLocked && selected ? element : null;
  useEffect(() => {
    const at = selected;
    onArtSelectRef.current?.(
      artEl && at
        ? { path: at, el: artEl, set: (el) => updateRef.current(at, el as unknown as ContentNode) }
        : null,
    );
  }, [artEl, selected]);
  useEffect(() => () => onArtSelectRef.current?.(null), []);

  const itemOp = useCallback(
    (level: number, op: 'duplicate' | 'remove' | 'up' | 'down') => {
      const lv = levels[level];
      if (!lv || !selected) return;
      const cur = draftRef.current;
      if (op === 'duplicate') {
        replace(duplicateItem(cur, lv.array, lv.index));
        setSelected(retarget(selected, lv.path, lv.array, lv.index + 1));
      } else if (op === 'remove') {
        const next = removeItem(cur, lv.array, lv.index);
        if (next !== cur) offerUndo(removedItems(cur, [{ array: lv.array, index: lv.index }], [], `Deleted the ${itemName(lv.array).toLowerCase()}`));
        replace(next);
        setSelected(null);
      } else {
        const to = lv.index + (op === 'up' ? -1 : 1);
        replace(moveItem(cur, lv.array, lv.index, to));
        setSelected(retarget(selected, lv.path, lv.array, to));
      }
      setMulti([]);
      setEditingPath(null);
    },
    [levels, selected, replace, offerUndo],
  );

  const freeList = () => (getAt(draftRef.current, FREE_KEY) as DeckElement[] | undefined) ?? [];
  const insert = useCallback(
    (kind: InsertKind, at?: { x: number; y: number }, patch?: Partial<DeckElement>) => {
      const list = freeList();
      const el = { ...newFreeElement(kind, list.length), ...patch } as DeckElement;
      // Double-click on the slide: the text starts where the pointer is.
      if (at && el.box)
        el.box = { ...el.box, x: clamp(at.x - 1, 0, 100 - (el.box.w ?? 20)), y: clamp(at.y - 3, 0, 94) };
      setBgSel(false);
      replace(setAt(draftRef.current, FREE_KEY, [...list, el]));
      setSelected(`${FREE_KEY}.${list.length}`);
      setMulti([]);
      // New text starts typing with its placeholder selected, so the first keystroke replaces it.
      if (el.kind === 'text')
        requestAnimationFrame(() => {
          const path = `${FREE_KEY}.${list.length}`;
          startTyping(path);
          requestAnimationFrame(() => {
            const node = slideRef.current && findNode(slideRef.current, path);
            const sel = window.getSelection();
            if (!node || !sel) return;
            const r = document.createRange();
            r.selectNodeContents(node);
            sel.removeAllRanges();
            sel.addRange(r);
          });
        });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [replace],
  );
  const duplicateFree = useCallback(() => {
    if (!selected || !isFree || !element) return;
    const list = freeList();
    const b = element.box ?? {};
    const copy = withBox(structuredClone(element), { ...b, x: (b.x ?? 0) + 2, y: (b.y ?? 0) + 3 });
    if (copy.lock) delete copy.lock;
    delete copy.group;
    replace(setAt(draftRef.current, FREE_KEY, [...list, copy]));
    setSelected(`${FREE_KEY}.${list.length}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, isFree, element, replace]);
  const removeFree = useCallback(() => {
    if (!selected || !isFree) return;
    const i = Number(selected.split('.')[1]);
    const list = freeList().filter((_, j) => j !== i);
    const next = { ...draftRef.current };
    if (list.length) next[FREE_KEY] = list;
    else delete next[FREE_KEY];
    offerUndo(removedItems(draftRef.current, [{ array: FREE_KEY, index: i }], [], deletedText([getAt(draftRef.current, selected)])));
    replace(next);
    setSelected(null);
    setMulti([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, isFree, replace]);

  /** Every selected path (main one first), without locked ones. */
  const group = useCallback(
    () =>
      [selected, ...multi].filter((p): p is string => {
        if (!p) return false;
        const n = getAt(draftRef.current, p);
        return isElement(n) && !(n.lock && !(n.lock === 'admin' && isAdmin));
      }),
    [selected, multi, isAdmin],
  );

  const setHidden = useCallback(
    (hidden: boolean) => {
      let next = draftRef.current;
      for (const p of group()) {
        const n = getAt(next, p) as DeckElement;
        const el = { ...n };
        if (hidden) el.hidden = true;
        else delete el.hidden;
        next = setAt(next, p, el);
      }
      if (hidden) offerUndo(removedItems(draftRef.current, [], group(), deletedText(group().map((p) => getAt(draftRef.current, p)))));
      replace(next);
    },
    [group, replace, offerUndo],
  );

  const setLock = useCallback(
    (lock: ElementLock | undefined) => {
      let next = draftRef.current;
      for (const p of [selected, ...multi]) {
        const n = p ? getAt(next, p) : undefined;
        if (!p || !isElement(n)) continue;
        // Brand locks are for admins to set and lift.
        if ((n.lock === 'admin' || lock === 'admin') && !isAdmin) continue;
        const el = { ...n };
        if (lock) el.lock = lock;
        else delete el.lock;
        next = setAt(next, p, el);
      }
      replace(next);
    },
    [selected, multi, isAdmin, replace],
  );

  /** Rect of an element relative to the slide, in px. */
  const rectOf = (p: string) => {
    const slideEl = slideRef.current;
    const node = slideEl && findNode(slideEl, p);
    if (!slideEl || !node) return null;
    const s0 = slideEl.getBoundingClientRect();
    const r = node.getBoundingClientRect();
    return {
      l: r.left - s0.left,
      t: r.top - s0.top,
      r: r.right - s0.left,
      b: r.bottom - s0.top,
      W: s0.width,
      H: s0.height,
    };
  };
  const nudgeAll = (moves: { p: string; dx: number; dy: number }[]) => {
    let next = draftRef.current;
    for (const { p, dx, dy } of moves) {
      const n = getAt(next, p);
      if (!isElement(n) || (!dx && !dy)) continue;
      const b = n.box ?? {};
      next = setAt(next, p, withBox(n, { ...b, x: (b.x ?? 0) + dx, y: (b.y ?? 0) + dy }));
    }
    replace(next);
  };
  const align = (kind: AlignKind) => {
    const rs = group()
      .map((p) => ({ p, r: rectOf(p) }))
      .filter((x): x is { p: string; r: NonNullable<ReturnType<typeof rectOf>> } => !!x.r);
    if (rs.length < 2) return;
    const L = Math.min(...rs.map((x) => x.r.l));
    const R = Math.max(...rs.map((x) => x.r.r));
    const T = Math.min(...rs.map((x) => x.r.t));
    const B = Math.max(...rs.map((x) => x.r.b));
    const { W, H } = rs[0].r;
    nudgeAll(
      rs.map(({ p, r }) => {
        const px =
          kind === 'left'
            ? L - r.l
            : kind === 'right'
              ? R - r.r
              : kind === 'hcenter'
                ? (L + R) / 2 - (r.l + r.r) / 2
                : 0;
        const py =
          kind === 'top'
            ? T - r.t
            : kind === 'bottom'
              ? B - r.b
              : kind === 'vcenter'
                ? (T + B) / 2 - (r.t + r.b) / 2
                : 0;
        return { p, dx: (px / W) * 100, dy: (py / H) * 100 };
      }),
    );
  };
  const distribute = (axis: 'h' | 'v') => {
    const rs = group()
      .map((p) => ({ p, r: rectOf(p) }))
      .filter((x): x is { p: string; r: NonNullable<ReturnType<typeof rectOf>> } => !!x.r);
    if (rs.length < 3) return;
    const { W, H } = rs[0].r;
    const lo = (x: (typeof rs)[number]) => (axis === 'h' ? x.r.l : x.r.t);
    const size = (x: (typeof rs)[number]) => (axis === 'h' ? x.r.r - x.r.l : x.r.b - x.r.t);
    const sorted = [...rs].sort((a, b) => lo(a) - lo(b));
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const total = lo(last) + size(last) - lo(first);
    const gap = (total - sorted.reduce((sum, x) => sum + size(x), 0)) / (sorted.length - 1);
    let at = lo(first);
    nudgeAll(
      sorted.map((x) => {
        const d = at - lo(x);
        at += size(x) + gap;
        return axis === 'h' ? { p: x.p, dx: (d / W) * 100, dy: 0 } : { p: x.p, dx: 0, dy: (d / H) * 100 };
      }),
    );
  };

  const copyStyle = useCallback(() => {
    if (!element) return;
    if (element.kind === 'text') styleClip = { kind: 'text', style: element.style };
    else if (element.kind === 'image') styleClip = { kind: 'image', fx: element.fx };
    else if (element.kind === 'shape')
      styleClip = {
        kind: 'shape',
        fill: element.fill,
        stroke: element.stroke,
        strokeW: element.strokeW,
        radius: element.radius,
      };
    setClipTick((n) => n + 1);
  }, [element]);
  const canPaste = !!styleClip && !!element && styleClip.kind === element.kind;
  const pasteStyle = useCallback(() => {
    const clip = styleClip;
    if (!clip) return;
    let next = draftRef.current;
    for (const p of group()) {
      const n = getAt(next, p);
      if (!isElement(n) || n.kind !== clip.kind) continue;
      if (clip.kind === 'text' && n.kind === 'text') {
        const t: TextElement = { ...n };
        if (clip.style) t.style = { ...clip.style };
        else delete t.style;
        next = setAt(next, p, t);
      } else if (clip.kind === 'image' && n.kind === 'image') {
        const im = { ...n };
        if (clip.fx) im.fx = { ...clip.fx };
        else delete im.fx;
        next = setAt(next, p, im);
      } else if (clip.kind === 'shape' && n.kind === 'shape') {
        next = setAt(next, p, {
          ...n,
          fill: clip.fill,
          stroke: clip.stroke,
          strokeW: clip.strokeW,
          radius: clip.radius,
        });
      }
    }
    replace(next);
  }, [group, replace]);
  const applySlide =
    element?.kind === 'text' ? () => replace(styleAllText(draftRef.current, element.role, element.style)) : null;
  const applyDeck =
    element?.kind === 'text' && onApplyDeck
      ? () => {
          const { role, style } = element;
          // Save this slide first; the editor then rewrites every slide (this one included).
          flush();
          onApplyDeck((c) => styleAllText(c, role, style));
        }
      : null;

  // ---------- copy / cut / paste (elements and cards, across slides) ----------

  /** Where an element sits on the slide, as a free element's box (% of the slide). */
  const boxFor = (p: string, el: DeckElement): ElementBox => {
    if (p.startsWith(`${FREE_KEY}.`)) return { ...(el.box ?? {}) };
    const slideEl = slideRef.current;
    const node = slideEl && findNode(slideEl, p);
    if (!slideEl || !node) return { x: 30, y: 40, w: 40 };
    const s = slideEl.getBoundingClientRect();
    const r = node.getBoundingClientRect();
    const b: ElementBox = {
      x: ((r.left - s.left) / s.width) * 100,
      y: ((r.top - s.top) / s.height) * 100,
      rotate: el.box?.rotate,
      scale: el.box?.scale,
      opacity: el.box?.opacity,
    };
    if (el.kind === 'text' || el.kind === 'image' || el.kind === 'lineart') b.w = (r.width / s.width) * 100;
    if (el.kind === 'shape') {
      b.w = (r.width / s.width) * 100;
      b.h = (r.height / s.height) * 100;
    }
    return b;
  };

  /** Copy the selection: the selected elements, or the selected card. */
  const copySelection = (): boolean => {
    if (!selected) return false;
    if (selectedItem && levels[0]) {
      elementClip = {
        kind: 'item',
        array: levels[0].array,
        item: structuredClone(selectedItem),
        from: slide.id,
        text: clipText([selectedItem as ContentNode]),
      };
      setClipTick((n) => n + 1);
      return true;
    }
    const items = [selected, ...multi]
      .map((p) => ({ p, n: getAt(draftRef.current, p) }))
      .filter((x): x is { p: string; n: DeckElement } => isElement(x.n))
      .map(({ p, n }) => {
        const el = structuredClone(n);
        delete el.hidden;
        delete el.lock;
        return { el, box: boxFor(p, n) };
      });
    if (!items.length) return false;
    elementClip = { kind: 'elements', items, from: slide.id, text: clipText(items.map((i) => i.el)), pasted: {} };
    setClipTick((n) => n + 1);
    return true;
  };

  const cutSelection = (): boolean => {
    if (!copySelection()) return false;
    // Cut isn't a delete: it is on the clipboard.
    quiet.current = true;
    if (selectedItem) itemOp(0, 'remove');
    else if (isFree && !elementLocked) removeFree();
    else if (!elementLocked) {
      setHidden(true);
      setSelected(null);
      setMulti([]);
    }
    quiet.current = false;
    return true;
  };

  /** Paste what was copied. Elements become free elements; a card joins the same kind of cards. */
  const pasteClip = (): boolean => {
    const clip = elementClip;
    if (!clip) return false;
    if (clip.kind === 'item') {
      const arr = getAt(draftRef.current, clip.array);
      // Only where the cards have the same fields (a stat card doesn't fit among brief cards).
      const fields = (n: unknown) =>
        Object.keys((n as Content) ?? {})
          .filter((k) => !k.startsWith('_'))
          .sort()
          .join();
      if (!Array.isArray(arr) || (arr.length > 0 && fields(arr[0]) !== fields(clip.item))) {
        void notify({ title: 'Can’t paste that card here', message: 'A card only pastes into a slide that has the same kind of cards. Paste it as a free element on an empty spot instead.', tone: 'info' });
        return true;
      }
      replace(appendItem(draftRef.current, clip.array, clip.item));
      setSelected(`${clip.array}.${arr.length}`);
      setMulti([]);
      return true;
    }
    // Each paste a little lower right of the last one (the first on its own slide too), so it shows.
    const n = clip.pasted[slide.id] ?? 0;
    clip.pasted[slide.id] = n + 1;
    const step = clip.from === slide.id ? n + 1 : n;
    const list = freeList();
    // Pasted group members stay grouped, as a new group of their own.
    const regroup = new Map<string, string>();
    const added = clip.items.map(({ el, box }) => {
      const copy = structuredClone(el);
      if (copy.group) {
        if (!regroup.has(copy.group)) regroup.set(copy.group, `g${Math.random().toString(36).slice(2, 8)}`);
        copy.group = regroup.get(copy.group);
        if (clip.items.filter((it) => it.el.group === el.group).length < 2) delete copy.group;
      }
      return withBox(copy, { ...box, x: (box.x ?? 0) + step * 2, y: (box.y ?? 0) + step * 3 });
    });
    replace(setAt(draftRef.current, FREE_KEY, [...list, ...added]));
    setSelected(`${FREE_KEY}.${list.length}`);
    setMulti(added.slice(1).map((_, i) => `${FREE_KEY}.${list.length + i + 1}`));
    setEditingPath(null);
    return true;
  };

  /** Text from outside the app: a new text box. */
  const pasteText = (text: string) => {
    const list = freeList();
    const el = newFreeElement('text', list.length) as TextElement;
    replace(setAt(draftRef.current, FREE_KEY, [...list, { ...el, value: text.trim().slice(0, 4000) }]));
    setSelected(`${FREE_KEY}.${list.length}`);
    setMulti([]);
  };

  /** A picture file from outside the app: uploaded (inline data URL when there's no storage). */
  const uploadFile = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = String(reader.result);
        try {
          resolve((await api.uploadImage(dataUrl)).url);
        } catch {
          resolve(dataUrl);
        }
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });

  /** A new free picture, centred on a point of the slide (% of width / height) when given. */
  const addPicture = (src: string, at?: { x: number; y: number }) => {
    const list = freeList();
    const el = newFreeElement('image', list.length);
    if (at && el.box) {
      const w = el.box.w ?? 32;
      el.box = { ...el.box, x: clamp(at.x - w / 2, 0, 100 - w), y: clamp(at.y - 18, 0, 80) };
    }
    replace(setAt(draftRef.current, FREE_KEY, [...list, { ...el, src } as DeckElement]));
    setSelected(`${FREE_KEY}.${list.length}`);
    setMulti([]);
  };

  /** A picture from outside the app (screenshot, copied image): uploaded, then a new image. */
  const pasteImage = (file: File) => {
    void uploadFile(file).then((src) => addPicture(src));
  };

  /**
   * Put a picture into a shape (clipped to it). From the slide (imagePath): a free picture leaves the slide,
   * a template one is switched off and goes back where it was. From outside (src): only the shape changes.
   */
  const clipIntoShape = (shapePath: string, from: { imagePath: string } | { src: string }) => {
    let next = draftRef.current;
    const shape = getAt(next, shapePath) as ShapeElement | undefined;
    if (!shape || shape.kind !== 'shape') return;
    let pic: NonNullable<ShapeElement['image']>;
    let target = shapePath;
    if ('src' in from) pic = { src: from.src };
    else {
      const img = getAt(next, from.imagePath) as ImageElement | undefined;
      if (!img || img.kind !== 'image' || !img.src) return;
      pic = { src: img.src, ...(img.alt ? { alt: img.alt } : {}), ...(img.crop ? { crop: img.crop } : {}) };
      const fi = from.imagePath.match(/^_free\.(\d+)$/);
      if (fi) {
        const i = Number(fi[1]);
        const list = (getAt(next, FREE_KEY) as DeckElement[]).filter((_, j) => j !== i);
        next = { ...next };
        if (list.length) next[FREE_KEY] = list;
        else delete next[FREE_KEY];
        const si = shapePath.match(/^_free\.(\d+)$/);
        if (si && Number(si[1]) > i) target = `${FREE_KEY}.${Number(si[1]) - 1}`;
      } else {
        // Before the drag (the gesture's undo step): where the template picture sat.
        const before = past.current[past.current.length - 1];
        const box = before ? (getAt(before, from.imagePath) as ImageElement | undefined)?.box : img.box;
        next = setAt(next, from.imagePath, withBox({ ...img, hidden: true }, box ?? {}));
      }
    }
    next = setAt(next, target, { ...shape, image: pic });
    replace(next);
    setSelected(target);
    setMulti([]);
    setEditingPath(null);
  };

  /** The offer shown where a picture was dropped on a shape. Point in % of the slide. */
  const [clipOffer, setClipOffer] = useState<{
    shape: string;
    from: { imagePath: string } | { src: string };
    x: number;
    y: number;
  } | null>(null);
  const offerClip = (shape: string, from: { imagePath: string } | { src: string }, pt: { x: number; y: number }) => {
    const r = slideRef.current?.getBoundingClientRect();
    if (!r) return;
    setClipOffer({ shape, from, x: ((pt.x - r.left) / r.width) * 100, y: ((pt.y - r.top) / r.height) * 100 });
  };
  useEffect(() => {
    if (!clipOffer) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setClipOffer(null);
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [clipOffer]);

  /** Files dragged in from the desktop: over a shape it lights up; dropped there = offer to clip, elsewhere = a picture. */
  const dropTarget = useRef<HTMLElement | null>(null);
  const markDrop = (n: HTMLElement | null) => {
    if (dropTarget.current === n) return;
    dropTarget.current?.classList.remove('is-drop-target');
    dropTarget.current = n;
    n?.classList.add('is-drop-target');
  };
  /** A shape (clip target) or a picture (its picture gets replaced) under the pointer. */
  const shapeUnder = (x: number, y: number) =>
    document
      .elementsFromPoint(x, y)
      .map((n) => (n as HTMLElement).closest<HTMLElement>('.el-shape[data-path], .el-image[data-path]'))
      .find((n) => n && !n.classList.contains('shape-line')) ?? null;
  const onFileDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (!editable || !Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    markDrop(shapeUnder(e.clientX, e.clientY));
  };
  const onFileDrop = (e: React.DragEvent<HTMLElement>) => {
    if (!editable) return;
    const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith('image/'));
    const hit = dropTarget.current;
    const shape = hit?.classList.contains('el-shape') ? hit.getAttribute('data-path') : null;
    const onImage = hit?.classList.contains('el-image') ? hit.getAttribute('data-path') : null;
    // A photo mockup with several screens: which screen it was dropped on (0 = the picture itself).
    const screenNode = hit
      ? document
          .elementsFromPoint(e.clientX, e.clientY)
          .find((n): n is HTMLElement => n instanceof HTMLElement && n.matches('.scene-screen[data-screen]') && hit.contains(n))
      : undefined;
    const screenAt = Number(screenNode?.dataset.screen ?? 0);
    markDrop(null);
    if (!file) return;
    e.preventDefault();
    const r = slideRef.current?.getBoundingClientRect();
    const pt = { x: e.clientX, y: e.clientY };
    const at = r ? { x: ((pt.x - r.left) / r.width) * 100, y: ((pt.y - r.top) / r.height) * 100 } : undefined;
    void uploadFile(file).then((src) => {
      const img = onImage ? (getAt(draftRef.current, onImage) as ImageElement | undefined) : undefined;
      if (shape) offerClip(shape, { src }, pt);
      // Dropped on a picture (an empty one, or to swap it): that picture takes it, crop reset.
      else if (onImage && img?.kind === 'image' && !img.lock && screenAt > 0) {
        // One of the further screens: only its picture changes.
        const more = sceneOf(img.frame, img.mockup)?.more ?? [];
        const list = Array.from({ length: more.length }, (_, k) => img.screens?.[k] ?? { src: '' });
        list[screenAt - 1] = { src };
        update(onImage, { ...img, screens: list });
        setSelected(onImage);
      } else if (onImage && img?.kind === 'image' && !img.lock) {
        const { crop: _crop, ...rest } = img;
        update(onImage, { ...rest, src });
        setSelected(onImage);
      } else addPicture(src, at);
    });
  };

  const clipRef = useRef({ copySelection, cutSelection, pasteClip, pasteText, pasteImage });
  clipRef.current = { copySelection, cutSelection, pasteClip, pasteText, pasteImage };
  useEffect(() => {
    if (!editable) return;
    // Typing, a field in a panel, or text selected on the page: the browser's own copy / paste.
    const own = () => {
      const a = document.activeElement;
      if (isTyping(a)) return true;
      const sel = window.getSelection();
      return !!sel && !sel.isCollapsed && !slideRef.current?.contains(sel.anchorNode);
    };
    const onCopy = (e: ClipboardEvent, cut: boolean) => {
      if (own()) return;
      const c = clipRef.current;
      if (!(cut ? c.cutSelection() : c.copySelection())) return;
      e.preventDefault();
      e.clipboardData?.setData('text/plain', elementClip?.text ?? '');
      e.clipboardData?.setData(CLIP_MIME, '1');
    };
    const copy = (e: ClipboardEvent) => onCopy(e, false);
    const cut = (e: ClipboardEvent) => onCopy(e, true);
    const paste = (e: ClipboardEvent) => {
      if (own()) return;
      const dt = e.clipboardData;
      const c = clipRef.current;
      const text = dt?.getData('text/plain') ?? '';
      // Ours (also when the browser drops the custom type: the text then matches what we copied).
      if (elementClip && (dt?.types.includes(CLIP_MIME) || (text && text === elementClip.text))) {
        e.preventDefault();
        c.pasteClip();
        return;
      }
      const file = Array.from(dt?.files ?? []).find((f) => f.type.startsWith('image/'));
      if (file) {
        e.preventDefault();
        c.pasteImage(file);
        return;
      }
      if (text.trim()) {
        e.preventDefault();
        c.pasteText(text);
      } else if (elementClip) {
        e.preventDefault();
        c.pasteClip();
      }
    };
    document.addEventListener('copy', copy);
    document.addEventListener('cut', cut);
    document.addEventListener('paste', paste);
    return () => {
      document.removeEventListener('copy', copy);
      document.removeEventListener('cut', cut);
      document.removeEventListener('paste', paste);
    };
  }, [editable]);

  // Card look of the item the selection sits in, when the slide draws it as a card.
  const cardLevel = levels.find((lv) => slideRef.current?.querySelector(`[data-item="${CSS.escape(lv.path)}"]`));
  const cardPath = cardLevel ? `${cardLevel.path}.${CARD_KEY}` : null;

  const selPaths = selected ? [selected, ...multi] : [];
  const selGroup = (() => {
    if (selPaths.length < 2) return false;
    const first = getAt(draft, selPaths[0]);
    const id = isElement(first) ? first.group : undefined;
    if (!id) return false;
    const members = groupMembers(draft, selPaths[0]);
    return members.length === selPaths.length && selPaths.every((p) => members.includes(p));
  })();
  const layers: LayerRow[] = (() => {
    if (!editable) return [];
    const rows: (LayerRow & { z: number; i: number })[] = [];
    let i = 0;
    walkElements(draft, (el, p) => {
      rows.push({
        path: p,
        kind: el.kind,
        label: layerLabel(el, p),
        hidden: !!el.hidden,
        locked: !!el.lock,
        admin: el.lock === 'admin',
        group: el.group,
        free: p.startsWith(`${FREE_KEY}.`),
        deco: p.startsWith('deco.'),
        z: el.box?.z ?? 0,
        i: i++,
      });
    });
    // Front first: higher layer, then later in the slide (drawn on top).
    return rows.sort((a, b) => b.z - a.z || b.i - a.i).map(({ z: _z, i: _i, ...row }) => row);
  })();
  const actions: EditActions = {
    opacity: setOpacity,
    layers,
    selectLayer: (p, additive) => {
      setEditingPath(null);
      setBgSel(false);
      if (additive && selected && p !== selected) {
        setMulti((m) => (m.includes(p) ? m.filter((x) => x !== p) : [...m, p]));
        return;
      }
      setSelected(p);
      const members = groupMembers(draftRef.current, p);
      setMulti(members.length > 1 ? members.filter((x) => x !== p) : []);
    },
    layerZ: (p, to) => {
      const el = getAt(draftRef.current, p);
      if (!isElement(el)) return;
      const zs: number[] = [];
      walkElements(draftRef.current, (e) => zs.push(e.box?.z ?? 0));
      const cur = el.box?.z ?? 0;
      const z =
        to === 'front' ? Math.min(20, Math.max(...zs) + 1) : to === 'back' ? 0 : to === 'up' ? Math.min(20, cur + 1) : Math.max(0, cur - 1);
      if (z === cur && to !== 'back') return;
      // Send to back: everything else moves up one, so it really ends behind them.
      let next = draftRef.current;
      if (to === 'back')
        walkElements(next, (e, q) => {
          if (q !== p && (e.box?.z ?? 0) <= cur) next = setAt(next, q, withBox(e, { ...(e.box ?? {}), z: Math.min(20, (e.box?.z ?? 0) + 1) }));
        });
      next = setAt(next, p, withBox(el, { ...(el.box ?? {}), z }));
      replace(next);
    },
    layerOrder: (order) => {
      // From the back forward, give each layer the lowest z that still draws it over the one behind it: the same z
      // when it already comes later on the slide (ties draw in slide order), one more otherwise.
      const seq: string[] = [];
      walkElements(draftRef.current, (_e, q) => seq.push(q));
      const pos = new Map(seq.map((q, i) => [q, i]));
      let next = draftRef.current;
      let z = 0;
      let prev = -1;
      [...order].reverse().forEach((q, k) => {
        const el = getAt(next, q);
        if (!isElement(el)) return;
        const i = pos.get(q) ?? 0;
        if (k > 0 && i < prev) z = Math.min(20, z + 1);
        prev = i;
        if ((el.box?.z ?? 0) !== z) next = setAt(next, q, withBox(el, { ...(el.box ?? {}), z }));
      });
      if (next !== draftRef.current) replace(next);
    },
    layerToggle: (p, what) => {
      const el = getAt(draftRef.current, p);
      if (!isElement(el)) return;
      if (el.lock === 'admin' && !isAdmin) return;
      const copy = { ...el } as DeckElement;
      if (what === 'hidden') {
        if (copy.hidden) delete copy.hidden;
        else copy.hidden = true;
      } else if (copy.lock) delete copy.lock;
      else copy.lock = 'pm';
      replace(setAt(draftRef.current, p, copy));
    },
    grouped: selGroup,
    makeGroup: () => {
      const paths = selPaths.filter((p) => isElement(getAt(draftRef.current, p)));
      if (paths.length < 2) return;
      replace(setGroup(draftRef.current, paths, `g${Math.random().toString(36).slice(2, 8)}`));
    },
    ungroup: () => {
      const paths = selPaths.flatMap((p) => groupMembers(draftRef.current, p));
      if (!paths.length) return;
      replace(setGroup(draftRef.current, [...new Set(paths)], null));
    },
    items: levels,
    item: itemOp,
    card: cardPath ? { path: cardPath, style: getAt(draft, cardPath) as CardStyle | undefined } : null,
    setCard: (style) => {
      if (!cardLevel) return;
      const item = { ...(getAt(draftRef.current, cardLevel.path) as Content) };
      if (style && Object.keys(style).length) item[CARD_KEY] = style as unknown as ContentNode;
      else delete item[CARD_KEY];
      replace(setAt(draftRef.current, cardLevel.path, item));
    },
    free: isFree,
    duplicateFree,
    removeFree,
    insert,
    work: setCutWork,
    setElementAt: (path, el) => update(path, el as unknown as ContentNode),
    setHidden,
    setLock,
    isAdmin,
    multi,
    align,
    distribute,
    copyStyle,
    pasteStyle: canPaste ? pasteStyle : null,
    applySlide,
    applyDeck,
    slideIds: visible.map((v, i) => ({ id: v.id, label: v.label, n: i + 1 })),
    nextStep: slideSteps(draft) + 1,
    copy: () => void copySelection(),
    cut: () => void cutSelection(),
    paste: elementClip ? () => void pasteClip() : null,
    unclip:
      selected && element?.kind === 'shape' && element.image?.src
        ? () => {
            const shape = element as ShapeElement;
            const pic = shape.image!;
            const list = freeList();
            const b = shape.box ?? {};
            const img: ImageElement = {
              kind: 'image',
              src: pic.src,
              alt: pic.alt ?? '',
              frame: 'none',
              ...(pic.crop ? { crop: pic.crop } : {}),
              box: { x: (b.x ?? 0) + 2, y: (b.y ?? 0) + 3, w: b.w ?? 24 },
            };
            let next = setAt(draftRef.current, selected, { ...shape, image: undefined });
            next = setAt(next, FREE_KEY, [...list, img]);
            replace(next);
            setSelected(`${FREE_KEY}.${list.length}`);
            setMulti([]);
          }
        : undefined,
  };
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  // Editing keys: arrows nudge the selected element (1%, Shift 5%), Ctrl+Z / Ctrl+Shift+Z undo / redo,
  // Esc deselects. Capture phase, so arrows don't also change slides.
  useEffect(() => {
    if (!editable) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      // Keys in an open dialog (e.g. Line art → Make your own) are the dialog's.
      if (e.target instanceof Element && e.target.closest('.modal-backdrop')) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        e.stopImmediatePropagation();
        redo();
        return;
      }
      if (mod && e.code === 'KeyG') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.shiftKey) actionsRef.current.ungroup();
        else actionsRef.current.makeGroup();
        return;
      }
      const el = elementRef.current;
      // 1–9 = 10–90% opacity, 0 = 100% (as in Figma), for whatever is selected (elements or a card).
      if (selected && !mod && !e.altKey && !e.shiftKey && /^Digit[0-9]$/.test(e.code) && !croppingRef.current) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const n = Number(e.code.slice(5));
        actionsRef.current.opacity(n === 0 ? 1 : n / 10);
        return;
      }
      if (e.key === 'Escape' && !selected) {
        setBgSel(false);
        return;
      }
      // A whole card selected: Delete removes it, Ctrl+D duplicates it, arrows nudge it.
      if (selected && !el && isItemPath(draftRef.current, selected)) {
        const act = actionsRef.current;
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          e.stopImmediatePropagation();
          act.item(0, 'remove');
        } else if (mod && e.key.toLowerCase() === 'd') {
          e.preventDefault();
          e.stopImmediatePropagation();
          act.item(0, 'duplicate');
        } else if (e.key === 'Escape') {
          e.stopImmediatePropagation();
          setSelected(null);
        } else {
          const dir: Record<string, [number, number]> = {
            ArrowLeft: [-1, 0],
            ArrowRight: [1, 0],
            ArrowUp: [0, -1],
            ArrowDown: [0, 1],
          };
          const d = dir[e.key];
          if (!d || mod) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          const k = e.shiftKey ? 5 : 1;
          const b = ((getAt(draftRef.current, selected) as Content)[ITEM_BOX_KEY] as ElementBox | undefined) ?? {};
          setItemBox(selected, { ...b, x: (b.x ?? 0) + d[0] * k, y: (b.y ?? 0) + d[1] * k });
        }
        return;
      }
      if (!selected || !el) return;
      const act = actionsRef.current;
      const locked = !!el.lock && !(el.lock === 'admin' && act.isAdmin);
      // Shift+H / Shift+V: flip a picture (as in Figma).
      if (e.shiftKey && !mod && !e.altKey && (e.code === 'KeyH' || e.code === 'KeyV') && el.kind === 'image' && !locked) {
        e.preventDefault();
        e.stopImmediatePropagation();
        update(selected, flipped(el, e.code === 'KeyH' ? 'x' : 'y'));
        return;
      }
      // Ctrl+Alt+C / V: copy and paste the style.
      if (mod && e.altKey && e.code === 'KeyC') {
        e.preventDefault();
        act.copyStyle();
        return;
      }
      if (mod && e.altKey && e.code === 'KeyV') {
        e.preventDefault();
        act.pasteStyle?.();
        return;
      }
      // Ctrl+D: duplicate the free element, or the card / step it sits in.
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (act.free) act.duplicateFree();
        else if (act.items.length) act.item(0, 'duplicate');
        return;
      }
      // Delete: remove a free element; switch a template element off (it can be switched back on).
      if ((e.key === 'Delete' || e.key === 'Backspace') && !croppingRef.current) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (act.free && !locked) act.removeFree();
        else if (!el.hidden && !locked) {
          act.setHidden(true);
          // Gone from view: drop the selection too (Layers or Ctrl+Z bring it back).
          setSelected(null);
          setMulti([]);
        }
        return;
      }
      if (croppingRef.current && (e.key === 'Escape' || e.key === 'Enter')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setCropping(null);
        return;
      }
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        setSelected(null);
        setMulti([]);
        return;
      }
      // Crop mode: arrows move the picture inside its frame (1%, Shift 10%), + / − zoom, 0 = as the layout places it.
      if (croppingRef.current && !mod) {
        const at = croppingRef.current;
        const img = getAt(draftRef.current, at);
        if (isElement(img) && img.kind === 'image') {
          const c = img.crop ?? DEFAULT_CROP;
          const k = e.shiftKey ? 0.1 : 0.01;
          // A flipped picture shows mirrored (a photo mockup flips its device, not the picture on it).
          const own = !img.frame.startsWith('scene:');
          const fx = own && img.flipX ? -1 : 1;
          const fy = own && img.flipY ? -1 : 1;
          const moves: Record<string, [number, number]> = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
          const mv = moves[e.key];
          let next: ImageElement | null = null;
          if (mv) next = { ...img, crop: cleanCrop({ ...c, x: c.x + mv[0] * fx * k, y: c.y + mv[1] * fy * k }) };
          else if (e.key === '+' || e.key === '=') next = { ...img, crop: cleanCrop({ ...c, zoom: c.zoom + k }) };
          else if (e.key === '-' || e.key === '_') next = { ...img, crop: cleanCrop({ ...c, zoom: c.zoom - k }) };
          else if (e.key === '0') {
            const { crop: _gone, ...rest } = img;
            next = rest;
          }
          if (next) {
            e.preventDefault();
            e.stopImmediatePropagation();
            update(at, next);
            return;
          }
        }
      }
      const dir: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      const d = dir[e.key];
      if (!d || mod) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if ((slideRef.current?.getBoundingClientRect().width ?? 0) < BOX_MIN_WIDTH) return;
      const k = e.shiftKey ? 5 : 1;
      // Nudge everything selected (locked ones stay).
      let next = draftRef.current;
      for (const p of [selected, ...multiRef.current]) {
        const n = getAt(next, p);
        if (!isElement(n) || (n.lock && !(n.lock === 'admin' && act.isAdmin))) continue;
        const b = n.box ?? {};
        next = setAt(next, p, withBox(n, { ...b, x: (b.x ?? 0) + d[0] * k, y: (b.y ?? 0) + d[1] * k }));
      }
      if (next !== draftRef.current) {
        snapshot();
        draftRef.current = next;
        setDraft(next);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [editable, selected, undo, redo, update, snapshot, setItemBox]);

  const ask = async (instruction: string) => {
    if (!selected || !element || elementLocked) return;
    const target = selected;
    setBusy(true);
    setError(null);
    if (aiTimer.current) clearTimeout(aiTimer.current);
    setAi({ paths: [target], done: false });
    let ok = false;
    try {
      const res = await api.editElement({
        element,
        instruction,
        // Research + brief from the deck builder keep edits grounded in what we know about the client.
        context: aiContext(deck, slide, content),
      });
      // AI rewrites the content; where the element sits, its animation, link, lock… stay the PM's choice.
      const next = keepMeta(res.element, element);
      // Keep the crop while the picture stays the same.
      if (next.kind === 'image' && element.kind === 'image' && element.crop && next.src === element.src) next.crop = element.crop;
      update(target, next);
      ok = true;
    } catch (e) {
      void notify({ title: 'Ask AI couldn’t change this', message: aiError(e) });
    } finally {
      setBusy(false);
      // Done: the glow eases out over the new content; failed: it just stops.
      if (ok) {
        setAi({ paths: [target], done: true });
        aiTimer.current = setTimeout(() => setAi(null), 1100);
      } else setAi(null);
    }
  };

  /**
   * Ask AI about the whole slide: every visible, unlocked element goes along; the answer replaces elements by
   * path (layout, animation, links and locks stay), as one undo step. Changed elements get the afterglow.
   */
  // "Building…" placeholders left behind by a build that never finished (page closed, reloaded): taken away.
  useEffect(() => {
    if (!editable) return;
    const list = (getAt(draftRef.current, FREE_KEY) as DeckElement[] | undefined) ?? [];
    const keep = list.filter((el) => !isStaleBuild(el));
    if (keep.length !== list.length) replace(setAt(draftRef.current, FREE_KEY, keep));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per slide opened
  }, [slide.id, editable]);

  const askSlide = async (instruction: string, only?: string[]) => {
    const base = draftRef.current;
    const elements = askable(base, isAdmin, only);
    if (!Object.keys(elements).length) {
      void notify({ title: 'Nothing to change', message: only ? 'What you selected is locked or empty.' : 'This slide has nothing Ask AI can change yet.', tone: 'info' });
      return;
    }
    setBusy(true);
    setError(null);
    if (aiTimer.current) clearTimeout(aiTimer.current);
    // A selection glows itself; the whole slide glows round its edge.
    if (only) setAi({ paths: only, done: false });
    else {
      setAi(null);
      setAiSlide(true);
    }
    try {
      // Where each element sits (% of the slide), so new interactive elements land in free space or over what they replace.
      const layout: Record<string, { x: number; y: number; w: number; h: number }> = {};
      const node = slideRef.current;
      const frame = node?.getBoundingClientRect();
      if (node && frame?.width) {
        for (const path of Object.keys(elements)) {
          const r = findNode(node, path)?.getBoundingClientRect();
          if (!r || !r.width) continue;
          layout[path] = {
            x: ((r.left - frame.left) / frame.width) * 100,
            y: ((r.top - frame.top) / frame.height) * 100,
            w: (r.width / frame.width) * 100,
            h: (r.height / frame.height) * 100,
          };
        }
      }
      const look = lookOf(node);
      const res = await api.editSlide({ elements, instruction, context: aiContext(deck, slide, base), layout, look, slide: only ? undefined : slideSettings(slide) });
      // Applied onto the current draft: edits made meanwhile stay, unless the AI rewrote the same element.
      const done = applyAnswer(deck, slide, draftRef.current, res);
      // New interactive elements: a "building" placeholder where Claude placed each, filled in by its own request.
      const builds = (res.build ?? []).map((b) => ({ ...b, id: startBuild() }));
      const added = addFree(
        done.content,
        builds.map((b) => ({ kind: 'widget', name: 'Building…', html: buildingDoc(b.id, look), box: b.box }) as DeckElement),
      );
      const changed = [...done.changed, ...added.paths];
      const patch = only ? null : answerPatch(slide, res);
      if (changed.length) {
        replace(added.content);
        setAi({ paths: changed, done: true });
        aiTimer.current = setTimeout(() => setAi(null), 1400);
      } else setAi(null);
      if (patch) onAiPatch?.(patch, { ...slide, content: stripDecor(base, slide.block) });
      // The AI says what it couldn't do in a note.
      if (!changed.length && !patch && !res.rebuild?.length)
        void notify({
          title: 'Nothing changed',
          message: res.note || `Ask AI found nothing to change ${only ? 'in your selection' : 'on this slide'}. Try saying which text and how, e.g. “make the title shorter”.`,
          tone: 'info',
        });
      else if (res.note) void notify({ title: 'Done, with a note from Ask AI', message: res.note, tone: 'info' });
      // Build / change the interactive elements: one request each, the placeholder (or old version) stays until done.
      const at = (find: (el: DeckElement) => boolean) => {
        const list = (getAt(draftRef.current, FREE_KEY) as DeckElement[] | undefined) ?? [];
        const i = list.findIndex(find);
        return i < 0 ? null : `${FREE_KEY}.${i}`;
      };
      const failed: string[] = [];
      await Promise.all([
        ...builds.map(async (b) => {
          const mark = (el: DeckElement) => buildId(el) === b.id;
          try {
            const w = await api.aiWidget({ prompt: b.prompt, look, size: pxSize(b.box) });
            const path = at(mark);
            const cur = path && getAt(draftRef.current, path);
            if (path && isElement(cur) && cur.kind === 'widget') replace(setAt(draftRef.current, path, { ...cur, html: w.html, name: w.name }));
          } catch (e) {
            failed.push(aiError(e));
            const path = at(mark);
            if (path) {
              const i = Number(path.split('.')[1]);
              const list = (getAt(draftRef.current, FREE_KEY) as DeckElement[]).filter((_, j) => j !== i);
              let n = setAt(draftRef.current, FREE_KEY, list);
              // Nothing replaces what it would have: switch those back on.
              for (const h of res.hidden ?? []) {
                const cur = getAt(n, h);
                if (isElement(cur) && cur.hidden) n = setAt(n, h, { ...cur, hidden: false });
              }
              replace(n);
            }
          }
        }),
        ...(res.rebuild ?? []).map(async (r) => {
          const cur = getAt(draftRef.current, r.path);
          if (!isElement(cur) || cur.kind !== 'widget') return;
          if (!cur.html) return void failed.push(cur.live ? `${cur.name || 'An imported part'} runs from the imported file, so it is changed there` : `${cur.name || 'A built-in element'} is changed in its panel (or with Code first)`);
          try {
            const w = await api.aiWidget({ prompt: r.prompt, html: cur.html, look, size: pxSize(cur.box) });
            const now = getAt(draftRef.current, r.path);
            if (isElement(now) && now.kind === 'widget') replace(setAt(draftRef.current, r.path, { ...now, html: w.html, name: w.name || now.name }));
          } catch (e) {
            failed.push(aiError(e));
          }
        }),
      ]);
      builds.forEach((b) => endBuild(b.id));
      if (failed.length) void notify({ title: 'The interactive part didn’t work', message: failed[0] });
    } catch (e) {
      setAi(null);
      void notify({ title: 'Ask AI couldn’t change this slide', message: aiError(e) });
    } finally {
      setBusy(false);
      setAiSlide(false);
    }
  };
  /** The selection for Ask AI: one element is rewritten on its own; cards, several elements and demos as part of the slide. */
  const askSelection = (instruction: string) =>
    element && !elementLocked && !multi.length && element.kind !== 'widget' ? ask(instruction) : askSlide(instruction, [selected!, ...multi]);

  // A click outside the slide (the canvas around it, the top bar, the filmstrip…) drops the selection, the
  // background's too. Editor chrome that works on the selection keeps it: edit bar, Ask AI, rulers, panels, dialogs.
  useEffect(() => {
    if (!editable) return;
    const KEEP = '.editbar, .float-bar, .ask-ai-dock, .rulers, .panel, .panel-tab, .modal-backdrop, .drawer-backdrop, [role="dialog"], [role="menu"], [role="listbox"]';
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      const s = slideRef.current;
      if (!t || !s || !t.isConnected || s.contains(t) || t.closest(KEEP)) return;
      if (!selectedRef.current && !bgSelRef.current) return;
      setSelected(null);
      setMulti([]);
      setBgSel(false);
      setEditingPath(null);
      setCropping(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [editable]);

  /** Change the selected element; with several text elements selected, style changes go to all of them. */
  const changeSelected = (el: DeckElement) => {
    if (!selected) return;
    if (elementLocked) return;
    const prev = element;
    offerUndo(removedBy(draftRef.current, selected, el as unknown as ContentNode, itemName));
    let next = setAt(draftRef.current, selected, el);
    if (multi.length && prev?.kind === 'text' && el.kind === 'text') {
      const a = prev.style ?? {};
      const b = el.style ?? {};
      const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof TextStyle)[]);
      const changed = [...keys].filter((k) => a[k] !== b[k]);
      if (changed.length)
        for (const p of group()) {
          if (p === selected) continue;
          const n = getAt(next, p);
          if (!isElement(n) || n.kind !== 'text') continue;
          const st: TextStyle = { ...n.style };
          for (const k of changed) {
            if (b[k] === undefined) delete st[k];
            else (st as Record<string, unknown>)[k] = b[k];
          }
          next = setAt(next, p, { ...n, style: Object.keys(st).length ? st : undefined });
        }
    }
    replace(next);
  };

  // ---------- background scene: select, move, resize, recolor ----------

  const saveScene = useCallback(
    (patch: Partial<SceneSettings>) => {
      const next: SceneSettings = { ...sceneRef.current, ...patch };
      for (const k of ['x', 'y', 'color'] as const) if (!next[k]) delete next[k];
      if (next.zoom === undefined || Math.abs(next.zoom - 1) < 0.01) delete next.zoom;
      onScene?.(next);
    },
    [onScene],
  );

  const background: BackgroundActions | null =
    canBg && bgSel && !selected
      ? {
          zoom: sceneSettings.zoom ?? 1,
          moved: !!(sceneSettings.x || sceneSettings.y || (sceneSettings.zoom ?? 1) !== 1),
          color: sceneSettings.color,
          setZoom: (zoom) => saveScene({ zoom: clamp(zoom, ZOOM_MIN, ZOOM_MAX) }),
          reset: () => saveScene({ x: undefined, y: undefined, zoom: undefined }),
          setColor: (color) => saveScene({ color }),
        }
      : null;

  /** Drag the selected background: the scene follows the pointer, saved once on release. */
  const dragScene = (e: ReactPointerEvent<HTMLElement>) => {
    if (!background || e.button !== 0 || !onEmpty(e.target)) return;
    const rect = slideRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.preventDefault(); // no text selection while dragging the scene
    const x0 = sceneRef.current.x ?? 0;
    const y0 = sceneRef.current.y ?? 0;
    const sx = e.clientX;
    const sy = e.clientY;
    let last: { x: number; y: number } | null = null;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / rect.width;
      const dy = (ev.clientY - sy) / rect.height;
      if (!last && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return;
      last = { x: clamp(x0 + dx, -0.75, 0.75), y: clamp(y0 + dy, -0.75, 0.75) };
      setLiveScene(last);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (last) saveScene({ x: Math.round(last.x * 1000) / 1000, y: Math.round(last.y * 1000) / 1000 });
      setLiveScene(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // Wheel over the selected background resizes it.
  const bgRef = useRef(background);
  bgRef.current = background;
  useEffect(() => {
    const el = slideRef.current;
    if (!el || !editable) return;
    const onWheel = (e: WheelEvent) => {
      const bg = bgRef.current;
      if (!bg || !onEmpty(e.target)) return;
      e.preventDefault();
      bg.setZoom(Math.round(bg.zoom * Math.exp(-e.deltaY * 0.0015) * 100) / 100);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [editable]);

  // ---------- drag-select: a box from an empty spot selects every element / card it touches ----------
  /** The selection box while dragging, in % of the slide. */
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  /** The click that ends a drag-select must not clear what it selected. */
  const skipClick = useRef(false);
  const dragSelect = (e: ReactPointerEvent<HTMLElement>) => {
    const slideEl = slideRef.current;
    if (!editable || e.button !== 0 || !slideEl || !onEmpty(e.target)) return;
    const rect = slideEl.getBoundingClientRect();
    e.preventDefault(); // no text highlighting while dragging over the slide
    const sx = e.clientX;
    const sy = e.clientY;
    const keep = e.shiftKey ? [selected, ...multi].filter((p): p is string => !!p) : [];
    let box: DOMRect | null = null;
    const move = (ev: PointerEvent) => {
      if (!box && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
      const x = Math.min(sx, ev.clientX);
      const y = Math.min(sy, ev.clientY);
      box = new DOMRect(x, y, Math.abs(ev.clientX - sx), Math.abs(ev.clientY - sy));
      setMarquee({
        x: ((x - rect.left) / rect.width) * 100,
        y: ((y - rect.top) / rect.height) * 100,
        w: (box.width / rect.width) * 100,
        h: (box.height / rect.height) * 100,
      });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setMarquee(null);
      if (!box) return;
      skipClick.current = true;
      const b = box;
      // Everything the box touches (switched-off template pieces and editor chrome don't count)…
      const hit = Array.from(slideEl.querySelectorAll<HTMLElement>('[data-path]')).filter((n) => {
        if (n.closest('.xf, .el-off') || !n.getAttribute('data-path')) return false;
        const r = n.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom;
      });
      // …as whole blocks: a card is picked, not the texts inside it.
      const outer = hit.filter((n) => !hit.some((o) => o !== n && o.contains(n)));
      const paths: string[] = [...keep];
      for (const n of outer) {
        const path = n.getAttribute('data-path')!;
        for (const m of [path, ...groupMembers(draftRef.current, path)]) if (!paths.includes(m)) paths.push(m);
      }
      setEditingPath(null);
      setError(null);
      if (!paths.length) {
        setSelected(null);
        setMulti([]);
        return;
      }
      setBgSel(false);
      setSelected(paths[0]);
      setMulti(paths.slice(1));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const slideClick = (e: ReactMouseEvent<HTMLElement>) => {
    if (!editable) return;
    if (skipClick.current) {
      skipClick.current = false;
      return;
    }
    const item = itemUnder(e.target);
    if (item) {
      ctx.select(item, e.shiftKey);
      setEditingPath(null);
      return;
    }
    ctx.select(null);
    setEditingPath(null);
    setBgSel(canBg && onEmpty(e.target));
  };
  /** Double-click on an empty spot: a new text box right there, ready to type. */
  const slideDoubleClick = (e: ReactMouseEvent<HTMLElement>) => {
    const rect = slideRef.current?.getBoundingClientRect();
    if (!editable || !rect || !onEmpty(e.target) || rect.width < BOX_MIN_WIDTH) return;
    insert('text', {
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
    });
  };

  // ---- Right-click menu: what's under the pointer gets selected (unless it already is), then its actions. ----
  const [menu, setMenu] = useState<{ x: number; y: number; at: { x: number; y: number }; on: boolean } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const pictureInput = useRef<HTMLInputElement>(null);
  const pictureAt = useRef<{ x: number; y: number } | undefined>(undefined);
  const slideContextMenu = (e: ReactMouseEvent<HTMLElement>) => {
    if (!editable) return;
    const t = e.target as Element;
    // While typing, the browser's own menu (spelling, paste as text) is the useful one.
    if (editingPath && t.closest('[contenteditable="true"]')) return;
    e.preventDefault();
    const rect = slideRef.current?.getBoundingClientRect();
    if (!rect) return;
    const at = { x: ((e.clientX - rect.left) / rect.width) * 100, y: ((e.clientY - rect.top) / rect.height) * 100 };
    let path: string | null = null;
    if (t.closest('.xf')) path = selected;
    else if (!onEmpty(t)) {
      path = itemUnder(t) ?? t.closest('[data-path]')?.getAttribute('data-path') ?? null;
      // The text inside a shape: the shape.
      if (path?.endsWith('.text')) {
        const owner = getAt(draftRef.current, path.slice(0, -5));
        if (isElement(owner) && owner.kind === 'shape') path = path.slice(0, -5);
      }
    }
    if (path && path !== selected && !multi.includes(path)) ctx.select(path);
    if (!path) {
      ctx.select(null);
      setBgSel(false);
    }
    setEditingPath(null);
    setMenu({ x: e.clientX, y: e.clientY, at, on: !!path });
  };

  /** Delete from the menu: free elements go, template ones are switched off, a card is removed. */
  const deleteSelection = () => {
    if (selectedItem) return itemOp(0, 'remove');
    let next = draftRef.current;
    const gone: number[] = [];
    const off: string[] = [];
    for (const p of selPaths) {
      const n = getAt(next, p);
      if (!isElement(n) || (n.lock && !(n.lock === 'admin' && isAdmin))) continue;
      const free = freeIndex(p);
      if (free !== null) gone.push(free);
      else {
        off.push(p);
        next = setAt(next, p, { ...n, hidden: true } as DeckElement);
      }
    }
    if (gone.length) {
      const list = ((getAt(next, FREE_KEY) as DeckElement[] | undefined) ?? []).filter((_, i) => !gone.includes(i));
      next = { ...next };
      if (list.length) next[FREE_KEY] = list;
      else delete next[FREE_KEY];
    }
    if (gone.length || off.length) {
      const was = draftRef.current;
      offerUndo(removedItems(was, gone.map((index) => ({ array: FREE_KEY, index })), off, deletedText([...gone.map((i) => getAt(was, `${FREE_KEY}.${i}`)), ...off.map((p) => getAt(was, p))])));
    }
    replace(next);
    setSelected(null);
    setMulti([]);
  };

  const menuEntries = (): { title: string; entries: MenuEntry[] } => {
    const mod = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';
    const alt = mod === '⌘' ? '⌥' : 'Alt+';
    const shift = mod === '⌘' ? '⇧' : 'Shift+';
    const paste: MenuEntry = {
      label: 'Paste',
      icon: <ClipboardPaste size={14} />,
      kbd: `${mod}V`,
      onClick: () => void pasteClip(),
      disabled: !elementClip,
      title: elementClip ? undefined : 'Copy something first (this or another slide)',
    };
    if (!menu?.on || !selected) {
      // An empty spot of the slide.
      const wide = (slideRef.current?.getBoundingClientRect().width ?? 0) >= BOX_MIN_WIDTH;
      return {
        title: 'Slide',
        entries: [
          paste,
          'sep',
          ...(wide
            ? ([
                { label: 'Add text here', icon: <Type size={14} />, kbd: 'Double-click', onClick: () => insert('text', menu?.at) },
                {
                  label: 'Add a picture here…',
                  icon: <ImagePlus size={14} />,
                  onClick: () => {
                    pictureAt.current = menu?.at;
                    pictureInput.current?.click();
                  },
                },
              ] as MenuEntry[])
            : []),
          ...(canBg
            ? ([{ label: 'Move or resize the background', icon: <Wallpaper size={14} />, onClick: () => setBgSel(true) }] as MenuEntry[])
            : []),
          'sep',
          { label: 'Undo', icon: <Undo2 size={14} />, kbd: `${mod}Z`, onClick: undo, disabled: !past.current.length },
          { label: 'Redo', icon: <Redo2 size={14} />, kbd: `${shift}${mod}Z`, onClick: redo, disabled: !future.current.length },
          'sep',
          { label: rulers.on ? 'Hide rulers' : 'Show rulers', icon: <Ruler size={14} />, kbd: `${shift}R`, onClick: rulers.toggle },
        ],
      };
    }
    const act = actions;
    const copyCut: MenuEntry[] = [
      { label: 'Cut', icon: <Scissors size={14} />, kbd: `${mod}X`, onClick: act.cut, disabled: elementLocked },
      { label: 'Copy', icon: <ClipboardCopy size={14} />, kbd: `${mod}C`, onClick: act.copy },
      paste,
    ];
    if (selectedItem) {
      const lv = levels[0];
      return {
        title: 'Card',
        entries: [
          ...copyCut,
          { label: 'Duplicate', icon: <Copy size={14} />, kbd: `${mod}D`, onClick: () => act.item(0, 'duplicate') },
          'sep',
          { label: 'Move earlier', icon: <MoveUp size={14} />, onClick: () => act.item(0, 'up'), disabled: !lv || lv.index === 0 },
          { label: 'Move later', icon: <MoveDown size={14} />, onClick: () => act.item(0, 'down'), disabled: !lv || lv.index >= lv.count - 1 },
          'sep',
          { label: 'Delete', icon: <Trash2 size={14} />, kbd: 'Del', onClick: deleteSelection, danger: true, disabled: !lv || lv.count <= 1 },
        ],
      };
    }
    const els = selPaths.map((p) => getAt(draft, p)).filter(isElement) as DeckElement[];
    const several = els.length > 1;
    const allLocked = els.length > 0 && els.every((n) => !!n.lock);
    const adminLocked = els.some((n) => n.lock === 'admin') && !isAdmin;
    const z = (to: 'front' | 'back' | 'up' | 'down') => () => {
      // Front first when raising, back first when lowering, so the selection keeps its own order.
      const ps = selPaths.filter((p) => isElement(getAt(draftRef.current, p)));
      for (const p of to === 'front' || to === 'up' ? ps : [...ps].reverse()) act.layerZ(p, to);
    };
    const one = !several ? element : null;
    const title = several
      ? act.grouped
        ? `Group of ${els.length}`
        : `${els.length} selected`
      : one?.kind === 'text'
        ? 'Text'
        : one?.kind === 'image'
          ? one.qr
            ? 'QR code'
            : 'Picture'
          : one?.kind === 'shape'
            ? 'Shape'
            : one?.kind === 'icon'
              ? 'Icon'
              : one?.kind === 'button'
                ? 'Button'
                : 'Element';
    const canDuplicate = !several && (act.free || act.items.length > 0);
    return {
      title,
      entries: [
        ...(one && !elementLocked && (one.kind === 'text' || one.kind === 'shape')
          ? ([
              {
                label: 'Edit text',
                icon: <Type size={14} />,
                kbd: 'Double-click',
                onClick: () => startTyping(one.kind === 'shape' ? `${selected}.text` : selected),
              },
            ] as MenuEntry[])
          : []),
        ...(one?.kind === 'image' && one.src && !one.qr && !elementLocked
          ? ([{ label: 'Crop', icon: <Crop size={14} />, onClick: () => setCropping(selected) }] as MenuEntry[])
          : []),
        'sep',
        ...copyCut,
        ...(canDuplicate
          ? ([
              {
                label: act.free ? 'Duplicate' : 'Duplicate card',
                icon: <Copy size={14} />,
                kbd: `${mod}D`,
                onClick: () => (act.free ? act.duplicateFree() : act.item(0, 'duplicate')),
              },
            ] as MenuEntry[])
          : []),
        ...(one
          ? ([
              'sep',
              { label: 'Copy style', icon: <Paintbrush size={14} />, kbd: `${alt}${mod}C`, onClick: act.copyStyle },
              {
                label: 'Paste style',
                icon: <PaintBucket size={14} />,
                kbd: `${alt}${mod}V`,
                onClick: () => act.pasteStyle?.(),
                disabled: !act.pasteStyle || elementLocked,
              },
            ] as MenuEntry[])
          : []),
        'sep',
        { label: 'Bring to front', icon: <ArrowUpToLine size={14} />, onClick: z('front') },
        { label: 'Bring forward', icon: <ChevronUp size={14} />, onClick: z('up') },
        { label: 'Send backward', icon: <ChevronDown size={14} />, onClick: z('down') },
        { label: 'Send to back', icon: <ArrowDownToLine size={14} />, onClick: z('back') },
        'sep',
        ...(several && !act.grouped
          ? ([{ label: 'Group', icon: <Group size={14} />, kbd: `${mod}G`, onClick: act.makeGroup }] as MenuEntry[])
          : []),
        ...(els.some((n) => n.group)
          ? ([{ label: 'Ungroup', icon: <Ungroup size={14} />, kbd: `${shift}${mod}G`, onClick: act.ungroup }] as MenuEntry[])
          : []),
        {
          label: allLocked ? 'Unlock' : 'Lock',
          icon: allLocked ? <Unlock size={14} /> : <Lock size={14} />,
          onClick: () => act.setLock(allLocked ? undefined : 'pm'),
          disabled: adminLocked,
          title: adminLocked ? 'Brand lock: only admins change it' : undefined,
        },
        {
          label: 'Hide',
          icon: <EyeOff size={14} />,
          onClick: () => {
            quiet.current = true;
            act.setHidden(true);
            quiet.current = false;
            setSelected(null);
            setMulti([]);
          },
          disabled: elementLocked,
          title: 'Switched off: a ghost here, gone for the audience (Layers brings it back)',
        },
        'sep',
        { label: 'Delete', icon: <Trash2 size={14} />, kbd: 'Del', onClick: deleteSelection, danger: true, disabled: elementLocked },
      ],
    };
  };

  const typingSel =
    !!editingPath &&
    !!selected &&
    (editingPath === selected || editingPath === `${selected}.text` || editingPath.startsWith(`${selected}.rows.`));
  const Block = BLOCKS[slide.block];
  const cards = cardVars(slide.cards);

  return (
    <SlideContext.Provider value={ctx}>
      <div className="slide-shell">
        {/* In the middle of the top bar, not over the slide: the canvas keeps the height. */}
        {editable &&
          toolSlot &&
          createPortal(
            <EditBar
              path={selected}
              element={element}
              error={error}
              onChange={changeSelected}
              actions={actions}
              locked={elementLocked}
              typing={typingSel}
              brand={deck.theme.brand.primary}
              palette={deckPalette(deck)}
              canUndo={past.current.length > 0}
              canRedo={future.current.length > 0}
              onUndo={undo}
              onRedo={redo}
              cropping={!!croppingEl}
              onCrop={(on) => setCropping(on && selected ? selected : null)}
              background={background}
              item={
                itemEl && selected ? { el: itemEl, onChange: (el: DeckElement) => setItemBox(selected, el.box) } : null
              }
              brandColor={deck.theme.brand.primary}
              rulers={rulers.on}
              onRulers={rulers.toggle}
              onShowArt={onShowArt}
              slideRef={slideRef}
              panelSlot={panelSlot}
              onMore={onMoreSettings}
            />,
            toolSlot,
          )}
        {editable && (
          <AskAI
            slideRef={slideRef}
            selection={selected && !(elementLocked && !multi.length) ? { count: multi.length + 1, element: multi.length ? null : element } : null}
            targetKey={selected && !elementLocked ? `el:${selected}:${multi.length}` : 'slide'}
            slideType={slideTypeLabel(slideType(slide))}
            picked={deckAi?.picked ?? 0}
            deckBusy={deckAi?.busy ?? false}
            openSignal={deckAi?.openSignal ?? 0}
            busy={busy}
            onAsk={(scope, t) => {
              if (scope === 'selection') void askSelection(t);
              else if (scope === 'slide') void askSlide(t);
              else deckAi?.ask(t, scope);
            }}
          />
        )}
        <div className={cls('slide-wrap', showRulers && 'has-rulers')}>
        <FixedFit on={!!slide.fixed && !editable} background={scene && sceneOutside ? undefined : theme.scene.background}>
        <section
          className={cls(
            'slide',
            slide.fixed ? 'is-fixed' : deck.theme.skin && `skin-${deck.theme.skin}`,
            `lvl-${layer}`,
            `tone-${theme.tone}`,
            theme.accentBrand && 'accent-brand',
            theme.glowBrand && 'glow-brand',
            `block-${slide.block}`,
            `layout-${layoutOf(slide).variant}`,
            !layoutOf(slide).borders && 'no-borders',
            !layoutOf(slide).art && 'no-art',
            editable && 'is-editing',
            background && 'bg-selected',
            liveScene && 'bg-moving',
            aiSlide && 'ai-slide-working',
            scene && sceneOutside && 'scene-outside',
          )}
          style={cards ? { ...theme.vars, ...cards.style } : theme.vars}
          data-cs={cards?.['data-cs']}
          ref={slideRef}
          onClick={slideClick}
          onDoubleClick={slideDoubleClick}
          onContextMenu={slideContextMenu}
          onDragOver={onFileDragOver}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) markDrop(null);
          }}
          onDrop={onFileDrop}
          onPointerDown={(e) => {
            const item = editable ? itemUnder(e.target) : null;
            if (item) xfRef.current?.start('move', e, item);
            else if (background) dragScene(e);
            else dragSelect(e);
          }}
          data-slide={slide.id}
        >
          {slide.bg?.src && <SlidePictureLayer bg={slide.bg} />}
          {scene && !sceneOutside && <ImmersiveBackdrop {...scene} still={still} />}
          {layer !== 'regular' && <div className="glow" aria-hidden />}
          {layer !== 'regular' && <div className="grain" aria-hidden />}
          <div className="slide-inner">
            <Block />
            <FreeLayer />
          </div>
          {!slide.fixed && (
            <footer className="slide-foot">
              <T p="deco.footLabel" as="span" className="foot-label" />
              <T p="deco.footNum" as="span" className="foot-num" />
            </footer>
          )}
          {croppingEl && selected && (
            <CropOverlay
              slideRef={slideRef}
              path={selected}
              element={croppingEl}
              onStart={snapshot}
              onLive={(el) => update(selected, el, true)}
              onDone={() => setCropping(null)}
            />
          )}
          {editable && cutWork && <CutProgress slideRef={slideRef} work={cutWork} />}
          {marquee && (
            <div
              className="marquee"
              style={{ left: `${marquee.x}%`, top: `${marquee.y}%`, width: `${marquee.w}%`, height: `${marquee.h}%` }}
              aria-hidden
            />
          )}
          {editable && !croppingEl && (
            <Transformer
              apiRef={xfRef}
              slideRef={slideRef}
              path={selected}
              element={element ?? itemEl}
              isItem={!!itemEl}
              group={multi}
              locked={elementLocked}
              isAdmin={isAdmin}
              typing={typingSel}
              getEl={(p) => {
                const n = getAt(draftRef.current, p);
                if (isElement(n)) return n;
                return isItemPath(draftRef.current, p) ? itemTarget(n as Content) : null;
              }}
              onStart={snapshot}
              onLive={(p, el) =>
                isElement(getAt(draftRef.current, p)) ? update(p, el, true) : setItemBox(p, el.box, true)
              }
              select={(p) => {
                setSelected(p);
                setEditingPath(null);
              }}
              onTypeAt={startTyping}
              onDropOnShape={(img, shape, pt) => offerClip(shape, { imagePath: img }, pt)}
              rulerGuides={showRulers ? rulers.guides : undefined}
            />
          )}
          {clipOffer && (
            <div
              className="clip-offer"
              style={{ left: `${clipOffer.x}%`, top: `${clipOffer.y}%` }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <span>Put the picture in this shape?</span>
              <button
                type="button"
                className="clip-yes"
                onClick={() => {
                  clipIntoShape(clipOffer.shape, clipOffer.from);
                  setClipOffer(null);
                }}
              >
                Clip to shape
              </button>
              <button
                type="button"
                onClick={() => {
                  // A file from the desktop still lands on the slide, as its own picture.
                  if ('src' in clipOffer.from) addPicture(clipOffer.from.src, clipOffer);
                  setClipOffer(null);
                }}
              >
                Keep separate
              </button>
            </div>
          )}
          {background && (
            <div className="bg-frame" aria-hidden>
              <span className="bg-frame-tag">
                {liveScene ? 'Moving background' : `Background · ${Math.round(background.zoom * 100)}%`}
              </span>
            </div>
          )}
          {slide.hidden && editable && <div className="hidden-flag">Hidden from the deck</div>}
        </section>
        </FixedFit>
        {showRulers && (
          <Rulers slideRef={slideRef} selected={selected} guides={rulers.guides} onGuides={rulers.setGuides} />
        )}
        {editable && menu && (() => {
          const m = menuEntries();
          return <CanvasMenu x={menu.x} y={menu.y} title={m.title} entries={m.entries} onClose={closeMenu} />;
        })()}
        {editable && (
          <input
            ref={pictureInput}
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f || !f.type.startsWith('image/')) return;
              try {
                const dataUrl = await prepareImage(f);
                const src = await api.uploadImage(dataUrl).then((r) => r.url, () => dataUrl);
                addPicture(src, pictureAt.current);
              } catch {
                void notify({ title: 'Could not add the picture', message: 'That file could not be read. Try another one.' });
              }
            }}
          />
        )}
        </div>
      </div>
    </SlideContext.Provider>
  );
}
