'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getAt,
  isElement,
  resolveLayer,
  setAt,
  withBox,
  type Content,
  type ContentNode,
  type Deck,
  type DeckElement,
  type Slide,
  type TextElement,
} from '@pm-deck/shared';
import { api } from '@/lib/api';
import { BLOCKS } from './blocks';
import { SlideContext, type SlideCtx } from './context';
import { EditBar } from './EditBar';
import { cls } from './elements';
import { ImmersiveBackdrop } from './ImmersiveBackdrop';
import { backdropProps, slideTheme } from './theme';
import { CropOverlay } from './CropOverlay';
import { layoutOf } from './layouts';
import { BOX_MIN_WIDTH, findNode, Transformer, type TransformerApi } from './Transformer';

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

/** Put the caret where the user double-clicked (or at the end). */
function placeCaret(node: HTMLElement, point?: { x: number; y: number }) {
  node.focus();
  const sel = window.getSelection();
  if (!sel) return;
  let range: Range | null = null;
  if (point) {
    const doc = document as Document & {
      caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    };
    if (doc.caretPositionFromPoint) {
      const pos = doc.caretPositionFromPoint(point.x, point.y);
      if (pos && node.contains(pos.offsetNode)) {
        range = document.createRange();
        range.setStart(pos.offsetNode, pos.offset);
      }
    } else if (document.caretRangeFromPoint) {
      const r = document.caretRangeFromPoint(point.x, point.y);
      if (r && node.contains(r.startContainer)) range = r;
    }
  }
  if (!range) {
    range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(false);
  }
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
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
}: SlideViewProps) {
  // The editable slide keeps a local working copy (fast while dragging) that autosaves into the deck.
  const [draft, setDraft] = useState<Content>(slide.content);
  const draftRef = useRef<Content>(slide.content);
  /** Last content handed to the deck (or received from it). */
  const savedRef = useRef<Content>(slide.content);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  const [selected, setSelected] = useState<string | null>(null);
  const [editingPath, setEditingPath] = useState<string | null>(null);
  /** Image being cropped (crop mode). */
  const [cropping, setCropping] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const slideRef = useRef<HTMLElement>(null);
  const xfRef = useRef<TransformerApi>(null);
  /** Undo / redo stacks of content states. */
  const past = useRef<Content[]>([]);
  const future = useRef<Content[]>([]);
  const [, setHistoryTick] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const content = editable ? draft : slide.content;
  const layer = resolveLayer(deck, slide);
  const theme = useMemo(() => slideTheme(deck, slide), [deck, slide]);
  const scene = useMemo(() => backdropProps(deck, slide, theme), [deck, slide, theme]);

  const flush = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (draftRef.current === savedRef.current) return;
    savedRef.current = draftRef.current;
    onCommitRef.current?.(slide.id, draftRef.current);
  }, [slide.id]);

  // Autosave after a pause in editing (a drag keeps resetting the timer, so it saves once, at the end).
  const onPendingRef = useRef(onPending);
  onPendingRef.current = onPending;
  useEffect(() => {
    if (!editable || draft === savedRef.current) return;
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
    draftRef.current = slide.content;
    setDraft(slide.content);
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

  /** Write into the working copy. Transient writes (live dragging) don't add an undo step; the gesture took one at its start. */
  const update = useCallback(
    (path: string, value: ContentNode, transient = false) => {
      if (!transient) snapshot();
      const next = setAt(draftRef.current, path, value);
      draftRef.current = next;
      setDraft(next);
      setError(null);
    },
    [snapshot],
  );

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
    setEditingPath(path);
    if (!path) return;
    setSelected(path);
    requestAnimationFrame(() => {
      const node = slideRef.current && findNode(slideRef.current, path);
      if (node) placeCaret(node, point);
    });
  }, []);

  const ctx: SlideCtx = {
    deck,
    slide,
    content,
    layer,
    editable,
    visible,
    selectedPath: editable ? selected : null,
    select: (path) => {
      setSelected(path);
      if (path !== editingPath) setEditingPath(null);
      setError(null);
    },
    update,
    editingPath: editable ? editingPath : null,
    setEditing: startTyping,
    grab: (e, path) => xfRef.current?.start('move', e, path),
    get: <T extends ContentNode = DeckElement>(path: string) => getAt(content, path) as T | undefined,
    goTo,
  };

  const selectedEl = selected ? (getAt(content, selected) as ContentNode) : null;
  const element = isElement(selectedEl) ? selectedEl : null;
  const elementRef = useRef(element);
  elementRef.current = element;
  // Crop mode ends when the selection moves on.
  useEffect(() => {
    if (cropping && cropping !== selected) setCropping(null);
  }, [cropping, selected]);
  const croppingEl = cropping && element?.kind === 'image' && element.src && cropping === selected ? element : null;

  const croppingRef = useRef(cropping);
  croppingRef.current = cropping;

  // Editing keys: arrows nudge the selected element (1%, Shift 5%), Ctrl+Z / Ctrl+Shift+Z undo / redo,
  // Esc deselects. Capture phase, so arrows don't also change slides.
  useEffect(() => {
    if (!editable) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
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
      const el = elementRef.current;
      if (!selected || !el) return;
      if (croppingRef.current && (e.key === 'Escape' || e.key === 'Enter')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setCropping(null);
        return;
      }
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        setSelected(null);
        return;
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
      const step = e.shiftKey ? 5 : 1;
      const b = el.box ?? {};
      update(
        selected,
        withBox(el, {
          ...b,
          x: (b.x ?? 0) + d[0] * step,
          y: (b.y ?? 0) + d[1] * step,
        }),
      );
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [editable, selected, undo, redo, update]);

  const ask = async (instruction: string) => {
    if (!selected || !element) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.editElement({
        element,
        instruction,
        context: {
          client: deck.client.name,
          industry: deck.client.industry,
          block: slide.block,
          slideText: slideText(content).join(' | ').slice(0, 2000),
          // From the deck builder, so edits stay grounded in what we know about the client.
          research: deck.research?.summary,
          brief: deck.brief?.slice(0, 3000),
        },
      });
      // AI rewrites the content; where the element sits on the slide stays the PM's choice.
      const next = withBox(res.element, element.box);
      // Keep the crop while the picture stays the same.
      if (next.kind === 'image' && element.kind === 'image' && element.crop && next.src === element.src) next.crop = element.crop;
      update(selected, next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'AI request failed');
    } finally {
      setBusy(false);
    }
  };

  const Block = BLOCKS[slide.block];
  const showBar = editable;

  return (
    <SlideContext.Provider value={ctx}>
      <div className="slide-shell">
        {showBar && (
          // Fixed one-row slot: when the bar wraps it floats over the slide instead of pushing it down,
          // so the slide never shifts under the pointer while you select or drag.
          <div className="editbar-slot">
            <EditBar
              path={selected}
              element={element}
              busy={busy}
              error={error}
              onAsk={ask}
              onChange={(el) => selected && update(selected, el)}
              typing={!!editingPath && editingPath === selected}
              brand={deck.theme.brand.primary}
              canUndo={past.current.length > 0}
              canRedo={future.current.length > 0}
              onUndo={undo}
              onRedo={redo}
              cropping={!!croppingEl}
              onCrop={(on) => setCropping(on && selected ? selected : null)}
            />
          </div>
        )}
        <section
          className={cls(
            'slide',
            `lvl-${layer}`,
            `tone-${theme.tone}`,
            theme.accentBrand && 'accent-brand',
            `block-${slide.block}`,
            `layout-${layoutOf(slide).variant}`,
            !layoutOf(slide).borders && 'no-borders',
            !layoutOf(slide).art && 'no-art',
            editable && 'is-editing',
            scene && sceneOutside && 'scene-outside',
          )}
          style={theme.vars}
          ref={slideRef}
          onClick={() => editable && ctx.select(null)}
          data-slide={slide.id}
        >
          {scene && !sceneOutside && <ImmersiveBackdrop {...scene} still={still} />}
          {layer !== 'regular' && <div className="glow" aria-hidden />}
          {layer !== 'regular' && <div className="grain" aria-hidden />}
          <div className="slide-inner">
            <Block />
          </div>
          <footer className="slide-foot">
            <span>{deck.client.name} × COdesign</span>
            <span>{number}</span>
          </footer>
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
          {editable && !croppingEl && (
            <Transformer
              apiRef={xfRef}
              slideRef={slideRef}
              path={selected}
              element={element}
              typing={!!editingPath && editingPath === selected}
              getEl={(p) => {
                const n = getAt(draftRef.current, p);
                return isElement(n) ? n : null;
              }}
              onStart={snapshot}
              onLive={(p, el) => update(p, el, true)}
              select={(p) => {
                setSelected(p);
                setEditingPath(null);
              }}
              onTypeAt={startTyping}
            />
          )}
          {slide.hidden && editable && <div className="hidden-flag">Hidden from the deck</div>}
        </section>
      </div>
    </SlideContext.Provider>
  );
}
