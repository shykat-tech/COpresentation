'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { findNode } from './Transformer';

/** The slide's design size: ruler numbers are in these pixels whatever size it is shown at. */
const SW = 1280;
const SH = 720;
/** Ruler thickness, px (keep in step with --rw in globals.css). */
const RW = 20;

/** Where the slide sits inside the canvas (.stage-frame), px. */
interface Geo {
  /** Slide left / top / width / height relative to the canvas. */
  l: number;
  t: number;
  w: number;
  h: number;
  /** Canvas size. */
  fw: number;
  fh: number;
}

/** Guides, in % of the slide (x for vertical lines, y for horizontal ones). */
export interface Guides {
  v: number[];
  h: number[];
}

interface RulerPrefs {
  on: boolean;
  guides: Guides;
}

const KEY = (deckId: string) => `copresentation.rulers.${deckId}`;
const EVENT = 'copresentation-rulers';
const EMPTY: RulerPrefs = { on: false, guides: { v: [], h: [] } };

function read(deckId: string): RulerPrefs {
  try {
    const raw = localStorage.getItem(KEY(deckId));
    if (!raw) return EMPTY;
    const p = JSON.parse(raw) as Partial<RulerPrefs>;
    const nums = (a: unknown) => (Array.isArray(a) ? a.filter((n): n is number => typeof n === 'number') : []);
    return { on: !!p.on, guides: { v: nums(p.guides?.v), h: nums(p.guides?.h) } };
  } catch {
    return EMPTY;
  }
}

/**
 * Rulers on / off and the guides, per deck, remembered in this browser (they're the PM's working aids,
 * not part of the deck). Every slide of the deck shares them, so margins line up from slide to slide.
 */
export function useRulers(deckId: string) {
  const [prefs, setPrefs] = useState<RulerPrefs>(EMPTY);
  useEffect(() => {
    setPrefs(read(deckId));
    const sync = () => setPrefs(read(deckId));
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [deckId]);
  const save = useCallback(
    (next: RulerPrefs) => {
      setPrefs(next);
      try {
        localStorage.setItem(KEY(deckId), JSON.stringify(next));
      } catch {
        /* private mode: this session only */
      }
      window.dispatchEvent(new Event(EVENT));
    },
    [deckId],
  );
  const latest = useRef(prefs);
  latest.current = prefs;
  return {
    on: prefs.on,
    guides: prefs.guides,
    toggle: useCallback(() => save({ ...latest.current, on: !latest.current.on }), [save]),
    setGuides: useCallback((guides: Guides) => save({ ...latest.current, guides }), [save]),
  };
}

const round = (v: number) => Math.round(v * 100) / 100;

/**
 * Top and left rulers along the canvas edges (under the top bar, beside the left panel), so turning them on never
 * moves or shrinks the slide. Numbers are in slide pixels (1280 × 720) lined up with the slide, and run on past it
 * (negative left of / above it); the selection's extent and the pointer are marked on them. Guides cross the slide. Drag out of a ruler to add a guide; drag a guide back onto it to remove it.
 */
export function Rulers({
  slideRef,
  selected,
  guides,
  onGuides,
}: {
  slideRef: RefObject<HTMLElement | null>;
  selected: string | null;
  guides: Guides;
  onGuides: (g: Guides) => void;
}) {
  const [geo, setGeo] = useState<Geo | null>(null);
  const [frame, setFrame] = useState<HTMLElement | null>(null);
  const [sel, setSel] = useState<{ l: number; t: number; r: number; b: number } | null>(null);
  const [ptr, setPtr] = useState<{ x: number; y: number } | null>(null);
  /** A guide being dragged: which axis, its index (-1 = new), where it is (%), and whether it would be removed. */
  const [drag, setDrag] = useState<{ axis: 'v' | 'h'; i: number; at: number; off: boolean } | null>(null);

  useEffect(() => {
    const el = slideRef.current;
    if (!el) return;
    const host = el.closest<HTMLElement>('.stage-frame');
    setFrame(host);
    // The slide moves without resizing when panels open or close: follow it every frame.
    let id = 0;
    const tick = () => {
      if (host) {
        const f = host.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        const next: Geo = { l: r.left - f.left, t: r.top - f.top, w: r.width, h: r.height, fw: f.width, fh: f.height };
        setGeo((g) =>
          g && g.l === next.l && g.t === next.t && g.w === next.w && g.h === next.h && g.fw === next.fw && g.fh === next.fh
            ? g
            : next,
        );
      }
      id = requestAnimationFrame(tick);
    };
    tick();
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      setPtr({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
    };
    const leave = () => setPtr(null);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(id);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
    };
  }, [slideRef]);

  // The selection's extent, followed every frame (it moves while dragging).
  useEffect(() => {
    if (!selected) {
      setSel(null);
      return;
    }
    let id = 0;
    const tick = () => {
      const s = slideRef.current;
      const n = s && findNode(s, selected);
      if (s && n) {
        const a = s.getBoundingClientRect();
        const b = n.getBoundingClientRect();
        const next = {
          l: round(((b.left - a.left) / a.width) * 100),
          r: round(((b.right - a.left) / a.width) * 100),
          t: round(((b.top - a.top) / a.height) * 100),
          b: round(((b.bottom - a.top) / a.height) * 100),
        };
        setSel((p) => (p && p.l === next.l && p.r === next.r && p.t === next.t && p.b === next.b ? p : next));
      } else setSel(null);
      id = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, [selected, slideRef]);

  /** Drag a guide (new from a ruler, or an existing one). Dropped back on the ruler or off the slide = removed. */
  const startGuide = (axis: 'v' | 'h', i: number) => (e: RPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const s = slideRef.current;
    if (!s) return;
    const place = (ev: { clientX: number; clientY: number }) => {
      const r = s.getBoundingClientRect();
      const raw = axis === 'v' ? ((ev.clientX - r.left) / r.width) * 100 : ((ev.clientY - r.top) / r.height) * 100;
      const off = raw < 0 || raw > 100;
      // Snap to whole slide pixels (and to 10 px with Shift).
      const unit = axis === 'v' ? SW : SH;
      const px = Math.round((raw / 100) * unit);
      const at = (Math.min(unit, Math.max(0, px)) / unit) * 100;
      return { at, off };
    };
    const first = place(e);
    setDrag({ axis, i, ...first });
    const onMove = (ev: PointerEvent) => {
      const p = place(ev);
      const unit = axis === 'v' ? SW : SH;
      const at = ev.shiftKey ? (Math.round(((p.at / 100) * unit) / 10) * 10 * 100) / unit : p.at;
      setDrag({ axis, i, at, off: p.off });
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const p = place(ev);
      const unit = axis === 'v' ? SW : SH;
      const at = ev.shiftKey ? (Math.round(((p.at / 100) * unit) / 10) * 10 * 100) / unit : p.at;
      setDrag(null);
      const list = guides[axis].slice();
      if (i >= 0) list.splice(i, 1);
      if (!p.off) list.push(round(at));
      onGuides({ ...guides, [axis]: list });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  if (!geo || !frame) return null;
  const kx = geo.w / SW; // screen px per slide px
  const ky = geo.h / SH;
  // Numbers every 100 slide px, or every 200 when the slide is shown small; across the whole canvas.
  const every = geo.w < 760 ? 200 : 100;
  const nums = (from: number, size: number, k: number) => {
    const out: number[] = [];
    for (let v = Math.ceil((RW - from) / k / every) * every; from + v * k <= size - 12; v += every) out.push(v);
    return out;
  };
  const xs = nums(geo.l, geo.fw, kx);
  const ys = nums(geo.t, geo.fh, ky);
  const pxOf = (axis: 'v' | 'h', at: number) => Math.round((at / 100) * (axis === 'v' ? SW : SH));
  const shown = (axis: 'v' | 'h') =>
    guides[axis]
      .map((at, i) => ({ at, i }))
      .filter((g) => !(drag && drag.axis === axis && drag.i === g.i));
  // Tick marks every 10 / 50 / 100 slide px, starting at the slide's edge.
  const ticks = (k: number, from: number, axis: 'x' | 'y') => ({
    backgroundSize:
      axis === 'x' ? `${10 * k}px 4px, ${50 * k}px 7px, ${100 * k}px 11px` : `4px ${10 * k}px, 7px ${50 * k}px, 11px ${100 * k}px`,
    backgroundPosition: axis === 'x' ? `${from}px 100%` : `100% ${from}px`,
  });
  const X = (pct: number) => geo.l + (pct / 100) * geo.w;
  const Y = (pct: number) => geo.t + (pct / 100) * geo.h;

  return createPortal(
    <div className="rulers" aria-hidden={false}>
      <div
        className="ruler ruler-x"
        style={ticks(kx, geo.l, 'x')}
        onPointerDown={startGuide('h', -1)}
        title="Drag down to add a guide"
      >
        {sel && <span className="ruler-sel" style={{ left: X(sel.l), width: X(sel.r) - X(sel.l) }} />}
        {xs.map((v) => (
          <span key={v} className="ruler-num" style={{ left: geo.l + v * kx }}>
            {v}
          </span>
        ))}
        {ptr && ptr.x >= 0 && ptr.x <= 100 && <span className="ruler-ptr" style={{ left: X(ptr.x) }} />}
      </div>
      <div
        className="ruler ruler-y"
        style={ticks(ky, geo.t, 'y')}
        onPointerDown={startGuide('v', -1)}
        title="Drag right to add a guide"
      >
        {sel && <span className="ruler-sel" style={{ top: Y(sel.t), height: Y(sel.b) - Y(sel.t) }} />}
        {ys.map((v) => (
          <span key={v} className="ruler-num" style={{ top: geo.t + v * ky }}>
            {v}
          </span>
        ))}
        {ptr && ptr.y >= 0 && ptr.y <= 100 && <span className="ruler-ptr" style={{ top: Y(ptr.y) }} />}
      </div>
      <span className="ruler-corner" aria-hidden />
      <div className="guides" aria-hidden style={{ left: geo.l, top: geo.t, width: geo.w, height: geo.h }}>
        {shown('v').map(({ at, i }) => (
          <span
            key={`v${i}`}
            className="guide guide-v"
            style={{ left: `${at}%` }}
            onPointerDown={startGuide('v', i)}
            title={`${pxOf('v', at)} px · drag back to the ruler to remove`}
          />
        ))}
        {shown('h').map(({ at, i }) => (
          <span
            key={`h${i}`}
            className="guide guide-h"
            style={{ top: `${at}%` }}
            onPointerDown={startGuide('h', i)}
            title={`${pxOf('h', at)} px · drag back to the ruler to remove`}
          />
        ))}
        {drag && (
          <span
            className={`guide guide-${drag.axis} is-dragging${drag.off ? ' is-off' : ''}`}
            style={drag.axis === 'v' ? { left: `${drag.at}%` } : { top: `${drag.at}%` }}
          >
            {!(drag.off && drag.i < 0) && <em>{drag.off ? 'Remove' : `${pxOf(drag.axis, drag.at)}`}</em>}
          </span>
        )}
      </div>
    </div>,
    frame,
  );
}
