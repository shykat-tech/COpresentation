'use client';

import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type MouseEvent as RMouseEvent,
  type PointerEvent as RPointerEvent,
  type Ref,
} from 'react';
import { flushSync } from 'react-dom';
import { isDecorPath, sizedByBox, withBox, type DeckElement, type ElementBox, type TextElement } from '@pm-deck/shared';
import { cls } from './elements';

/** Slide width (px) from which element boxes apply; keep in step with the container query in globals.css. */
export const BOX_MIN_WIDTH = 720;
const SNAP_PX = 6;
const DRAG_THRESHOLD = 3;
/** How close to a text box's side a double-click counts as the edge (fits the width). */
const EDGE_HIT_PX = 10;

type Handle = 'e' | 'w' | 'n' | 's' | 'ne' | 'nw' | 'se' | 'sw';
export type GestureKind = 'move' | 'rotate' | Handle;

/** Geometry of an element relative to the slide, in px. w/h are the unrotated size; l/t/r/b the on-screen bounds. */
interface Geo {
  cx: number;
  cy: number;
  w: number;
  h: number;
  l: number;
  t: number;
  r: number;
  b: number;
  W: number;
  H: number;
}

export function findNode(slide: HTMLElement, path: string): HTMLElement | null {
  return slide.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`);
}

function measure(slide: HTMLElement, path: string, box: ElementBox | undefined): Geo | null {
  const node = findNode(slide, path);
  if (!node) return null;
  const s = slide.getBoundingClientRect();
  const r = node.getBoundingClientRect();
  const k = box?.scale ?? 1;
  return {
    cx: r.left + r.width / 2 - s.left,
    cy: r.top + r.height / 2 - s.top,
    w: node.offsetWidth * k,
    h: node.offsetHeight * k,
    l: r.left - s.left,
    t: r.top - s.top,
    r: r.right - s.left,
    b: r.bottom - s.top,
    W: s.width,
    H: s.height,
  };
}

const same = (a: Geo | null, b: Geo | null) =>
  a === b || (!!a && !!b && a.cx === b.cx && a.cy === b.cy && a.w === b.w && a.h === b.h && a.W === b.W);

/** Horizontal padding + border, so a measured width can be turned back into a CSS width. */
function chrome(node: HTMLElement): number {
  const cs = getComputedStyle(node);
  if (cs.boxSizing === 'border-box') return 0;
  return ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce(
    (sum, k) => sum + (parseFloat(cs[k as keyof CSSStyleDeclaration] as string) || 0),
    0,
  );
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Snap one axis: returns the shift to apply and the guide position, if any edge lands near a target. */
function snapAxis(edges: number[], targets: number[], within = SNAP_PX): { shift: number; at: number | null } {
  let best = { shift: 0, at: null as number | null, d: within + 1 };
  for (const e of edges)
    for (const t of targets) {
      const d = Math.abs(t - e);
      if (d < best.d) best = { shift: t - e, at: t, d };
    }
  return best.d <= within ? { shift: best.shift, at: best.at } : { shift: 0, at: null };
}

/** Magnetic grid shown while dragging (columns × rows of the slide); keep in step with .xf.is-move in globals.css. */
const GRID_COLS = 24;
const GRID_ROWS = 12;
const GRID_SNAP_PX = 4;

interface Rect {
  l: number;
  t: number;
  r: number;
  b: number;
}

function relRect(n: Element, s: DOMRect): Rect {
  const r = n.getBoundingClientRect();
  return { l: r.left - s.left, t: r.top - s.top, r: r.right - s.left, b: r.bottom - s.top };
}

const overlaps = (a: Rect, b: Rect, tol = 1) =>
  a.l < b.r - tol && a.r > b.l + tol && a.t < b.b - tol && a.b > b.t + tol;

const shift = (r: Rect, dx: number, dy: number): Rect => ({ l: r.l + dx, t: r.t + dy, r: r.r + dx, b: r.b + dy });

/**
 * Nearest shift that moves `r` clear of every obstacle (and keeps it on the slide if it was on it):
 * pushes it out past an obstacle's edge, up to three hops, keeping the closest candidates.
 */
function freeSpot(r: Rect, obstacles: Rect[], W: number, H: number, gap: number): [number, number] | null {
  const inside = r.l >= 0 && r.t >= 0 && r.r <= W && r.b <= H;
  const fits = (m: Rect) =>
    (!inside || (m.l >= 0 && m.t >= 0 && m.r <= W && m.b <= H)) && !obstacles.some((o) => overlaps(m, o));
  let frontier: [number, number][] = [[0, 0]];
  const seen = new Set<string>();
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (let hop = 0; hop < 3 && frontier.length; hop++) {
    const next: [number, number][] = [];
    for (const [dx, dy] of frontier) {
      const m = shift(r, dx, dy);
      for (const o of obstacles) {
        if (!overlaps(m, o)) continue;
        const pushes: [number, number][] = [
          [o.l - gap - m.r, 0],
          [o.r + gap - m.l, 0],
          [0, o.t - gap - m.b],
          [0, o.b + gap - m.t],
        ];
        for (const [px, py] of pushes) {
          const c: [number, number] = [dx + px, dy + py];
          const key = `${Math.round(c[0])},${Math.round(c[1])}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const d = Math.hypot(c[0], c[1]);
          if (d >= bestD) continue;
          if (fits(shift(r, c[0], c[1]))) {
            best = c;
            bestD = d;
          } else next.push(c);
        }
      }
    }
    frontier = next.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1])).slice(0, 40);
  }
  return best;
}

/** Resized by scale (keeps proportions, corner handles only): icons, buttons and the template's logo slots. */
const scaled = (el: DeckElement, path: string) =>
  el.kind === 'icon' || el.kind === 'button' || (el.kind === 'image' && isDecorPath(path));

export interface TransformerApi {
  start: (kind: GestureKind, e: RPointerEvent<HTMLElement>, path: string) => void;
}

export interface TransformerProps {
  apiRef: Ref<TransformerApi>;
  slideRef: React.RefObject<HTMLElement | null>;
  /** Selected path and element (frame shows when set). */
  path: string | null;
  element: DeckElement | null;
  /** Other selected elements (Shift-click): they move along with the dragged one. */
  group?: string[];
  /** The selected element is locked: no frame handles, no moving. */
  locked?: boolean;
  /** The selection is a whole card: clicks pass through the frame to what is in it. */
  isItem?: boolean;
  isAdmin?: boolean;
  typing: boolean;
  getEl: (path: string) => DeckElement | null;
  /** Gesture began (after the drag threshold): take an undo snapshot. */
  onStart: () => void;
  /** Live update during a gesture (no undo entry). */
  onLive: (path: string, el: DeckElement) => void;
  select: (path: string) => void;
  onTypeAt: (path: string, point: { x: number; y: number }) => void;
  /** A picture was dropped onto a shape: offer to clip it into the shape. Point in client px. */
  onDropOnShape?: (imagePath: string, shapePath: string, point: { x: number; y: number }) => void;
  /** Ruler guides (% of the slide): moving snaps to them. */
  rulerGuides?: { v: number[]; h: number[] };
}

const HANDLES_W: Handle[] = ['nw', 'ne', 'se', 'sw', 'e', 'w'];
const HANDLES_S: Handle[] = ['nw', 'ne', 'se', 'sw'];
const HANDLES_SHAPE: Handle[] = ['nw', 'ne', 'se', 'sw', 'e', 'w', 'n', 's'];

const isLocked = (el: DeckElement, isAdmin: boolean) => !!el.lock && !(el.lock === 'admin' && isAdmin);

/** Selection frame drawn over the selected element: move, resize, rotate, with snap guides. */
export function Transformer({
  apiRef,
  slideRef,
  path,
  element,
  group = [],
  locked,
  isItem,
  isAdmin = false,
  typing,
  getEl,
  onStart,
  onLive,
  select,
  onTypeAt,
  onDropOnShape,
  rulerGuides,
}: TransformerProps) {
  const [geo, setGeo] = useState<Geo | null>(null);
  const [guides, setGuides] = useState<{ v: number[]; h: number[] }>({
    v: [],
    h: [],
  });
  const [active, setActive] = useState<GestureKind | null>(null);
  const latest = useRef({ getEl, onStart, onLive, select, path, group, isAdmin, onDropOnShape, rulerGuides });
  latest.current = { getEl, onStart, onLive, select, path, group, isAdmin, onDropOnShape, rulerGuides };
  const [members, setMembers] = useState<Geo[]>([]);

  // Follow the element every frame: layout, fonts, scrolling and animations all move it.
  useEffect(() => {
    if (!path) {
      setGeo(null);
      return;
    }
    let id = 0;
    const tick = () => {
      const s = slideRef.current;
      const g = s ? measure(s, path, latest.current.getEl(path)?.box) : null;
      setGeo((prev) => (same(prev, g) ? prev : g));
      const ms = s
        ? latest.current.group.map((p) => measure(s, p, latest.current.getEl(p)?.box)).filter((x): x is Geo => !!x)
        : [];
      setMembers((prev) => (prev.length === ms.length && prev.every((x, i) => same(x, ms[i])) ? prev : ms));
      id = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, [path, slideRef]);

  const startRef = useRef<TransformerApi['start']>(() => {});
  useImperativeHandle(apiRef, () => ({ start: (kind, e, p) => startRef.current(kind, e, p) }), []);

  startRef.current = (kind, e, p) => {
    {
      if (e.button !== 0) return;
      const slide = slideRef.current;
      const el0 = latest.current.getEl(p);
      if (!slide || !el0) return;
      const g0 = measure(slide, p, el0.box);
      // Narrow slides use the reflowed layout, where boxes don't apply: click still selects.
      if (!g0 || g0.W < BOX_MIN_WIDTH) return;
      // Locked: the click selects, nothing moves.
      if (isLocked(el0, latest.current.isAdmin)) return;
      // Dragging one of several selected elements moves them all.
      const { path: main, group: extra } = latest.current;
      const inGroup = !!main && extra.length > 0 && (p === main || extra.includes(p));
      const mates =
        kind === 'move' && inGroup
          ? [main!, ...extra]
              .filter((q) => q !== p)
              .map((q) => ({ q, el: latest.current.getEl(q) }))
              .filter((m): m is { q: string; el: DeckElement } => !!m.el && !isLocked(m.el, latest.current.isAdmin))
          : [];
      const mateNodes = mates.map((m) => findNode(slide, m.q)).filter(Boolean) as HTMLElement[];
      // Gallery tiles etc. have their own drag & drop for unselected images.
      if (kind === 'move' && (e.target as HTMLElement).closest('[draggable="true"]')) return;
      e.preventDefault();
      e.stopPropagation();

      const node = findNode(slide, p)!;
      const pad = chrome(node);
      const s0 = slide.getBoundingClientRect();
      const b0: ElementBox = el0.box ?? {};
      const x0 = b0.x ?? 0;
      const y0 = b0.y ?? 0;
      const th = ((b0.rotate ?? 0) * Math.PI) / 180;
      const cos = Math.cos(th);
      const sin = Math.sin(th);
      const R = (vx: number, vy: number): [number, number] => [vx * cos - vy * sin, vx * sin + vy * cos];
      const { W, H } = g0;
      const px0 = e.clientX;
      const py0 = e.clientY;
      let started = false;

      const live = (el: DeckElement) => flushSync(() => latest.current.onLive(p, el));

      // Moving: other elements give alignment targets (edges + centers) and, on drop, obstacles.
      const others =
        kind === 'move'
          ? Array.from(slide.querySelectorAll('[data-path]'))
              .filter((n) => n !== node && !n.contains(node) && !node.contains(n))
              .filter((n) => !mateNodes.some((m) => m === n || m.contains(n) || n.contains(m)))
              .map((n) => relRect(n, s0))
              .filter((o) => o.r - o.l > 2 && o.b - o.t > 2)
          : [];
      const gd = latest.current.rulerGuides;
      const tx = [
        0,
        W * 0.07,
        W / 2,
        W * 0.93,
        W,
        ...others.flatMap((o) => [o.l, (o.l + o.r) / 2, o.r]),
        ...(gd?.v ?? []).map((v) => (v / 100) * W),
      ];
      const ty = [
        0,
        H * 0.07,
        H / 2,
        H * 0.9,
        H,
        ...others.flatMap((o) => [o.t, (o.t + o.b) / 2, o.b]),
        ...(gd?.h ?? []).map((v) => (v / 100) * H),
      ];
      const gx = Array.from({ length: GRID_COLS + 1 }, (_, i) => (i * W) / GRID_COLS);
      const gy = Array.from({ length: GRID_ROWS + 1 }, (_, i) => (i * H) / GRID_ROWS);
      const startRect: Rect = { l: g0.l, t: g0.t, r: g0.r, b: g0.b };
      // Overlaps the template already has (text on an image…) are by design; only new ones get resolved.
      const obstacles = others.filter((o) => !overlaps(startRect, o) && (o.r - o.l) * (o.b - o.t) < 0.4 * W * H);
      let lastBox: ElementBox = b0;
      let free = false;
      // A picture (with a source) dragged alone over a shape: the shape lights up; dropping offers to clip.
      const canClip = kind === 'move' && el0.kind === 'image' && !!el0.src && !mates.length;
      let target: HTMLElement | null = null;
      let lastPt = { x: e.clientX, y: e.clientY };
      const shapeAt = (x: number, y: number) =>
        (document
          .elementsFromPoint(x, y)
          .map((n) => (n as HTMLElement).closest<HTMLElement>('.el-shape[data-path]'))
          .find((n) => n && n !== node && !node.contains(n) && !n.classList.contains('shape-line')) as HTMLElement | undefined) ??
        null;
      const setTarget = (n: HTMLElement | null) => {
        if (n === target) return;
        target?.classList.remove('is-drop-target');
        target = n;
        target?.classList.add('is-drop-target');
      };

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - px0;
        const dy = ev.clientY - py0;
        if (!started) {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
          started = true;
          latest.current.onStart();
          if (!inGroup) latest.current.select(p);
          setActive(kind);
        }

        if (kind === 'move') {
          if (canClip) {
            lastPt = { x: ev.clientX, y: ev.clientY };
            setTarget(shapeAt(ev.clientX, ev.clientY));
          }
          let sx = dx;
          let sy = dy;
          let v: number[] = [];
          let h: number[] = [];
          free = ev.altKey;
          if (!free) {
            // 1) other elements, slide edges / margins / center  2) back to the template spot  3) the grid
            const ex = [g0.l + dx, g0.cx + dx, g0.r + dx];
            const ey = [g0.t + dy, g0.cy + dy, g0.b + dy];
            const ax = snapAxis(ex, tx);
            const ay = snapAxis(ey, ty);
            if (ax.at !== null) {
              sx += ax.shift;
              v = [...new Set(tx.filter((t) => ex.some((e) => Math.abs(e + ax.shift - t) < 0.5)))];
            } else if (Math.abs((x0 / 100) * W + dx) <= SNAP_PX) sx = (-x0 / 100) * W;
            else sx += snapAxis(ex, gx, GRID_SNAP_PX).shift;
            if (ay.at !== null) {
              sy += ay.shift;
              h = [...new Set(ty.filter((t) => ey.some((e) => Math.abs(e + ay.shift - t) < 0.5)))];
            } else if (Math.abs((y0 / 100) * H + dy) <= SNAP_PX) sy = (-y0 / 100) * H;
            else sy += snapAxis(ey, gy, GRID_SNAP_PX).shift;
          }
          setGuides({ v, h });
          lastBox = { ...b0, x: x0 + (sx / W) * 100, y: y0 + (sy / H) * 100 };
          live(withBox(el0, lastBox));
          const ddx = (sx / W) * 100;
          const ddy = (sy / H) * 100;
          for (const m of mates) {
            const mb = m.el.box ?? {};
            flushSync(() =>
              latest.current.onLive(m.q, withBox(m.el, { ...mb, x: (mb.x ?? 0) + ddx, y: (mb.y ?? 0) + ddy })),
            );
          }
          return;
        }

        if (kind === 'rotate') {
          let a = (Math.atan2(ev.clientY - s0.top - g0.cy, ev.clientX - s0.left - g0.cx) * 180) / Math.PI + 90;
          if (ev.shiftKey) a = Math.round(a / 15) * 15;
          else {
            const n = Math.round(a / 45) * 45;
            if (Math.abs(a - n) < 3) a = n;
          }
          a = ((((a + 180) % 360) + 360) % 360) - 180;
          live(withBox(el0, { ...b0, rotate: a }));
          return;
        }

        // Resize: work in the element's own (rotated) axes.
        const hx = kind.includes('e') ? 1 : kind.includes('w') ? -1 : 0;
        const hy = kind.startsWith('n') ? -1 : kind.startsWith('s') ? 1 : 0;
        const ldx = dx * cos + dy * sin;
        const ldy = -dx * sin + dy * cos;
        const nw = Math.max(W * 0.02, g0.w + hx * ldx);
        const f = nw / g0.w;
        let el1: DeckElement;
        if (sizedByBox(el0)) {
          // Shapes: sides change one dimension, corners both.
          const nh = Math.max(2, g0.h + hy * ldy);
          el1 = withBox(el0, { ...b0, w: (nw / W) * 100, h: (nh / H) * 100 });
        } else if (scaled(el0, p)) {
          el1 = withBox(el0, {
            ...b0,
            scale: clamp((b0.scale ?? 1) * f, 0.2, 6),
          });
        } else {
          el1 = withBox(el0, { ...b0, w: ((nw - pad) / W) * 100 });
          // Corner handles on text scale the type with the box; side handles only re-wrap it.
          if (el1.kind === 'text' && hy !== 0) {
            const t = el1 as TextElement;
            el1 = {
              ...t,
              style: {
                ...t.style,
                scale: clamp((t.style?.scale ?? 1) * f, 0.4, 3),
              },
            };
          }
        }
        live(el1);
        // Keep the opposite edge / corner where it was (side handles keep the top edge).
        const g1 = measure(slide, p, el1.box);
        if (!g1) return;
        const eh = hy === 0 ? 1 : hy;
        const [aX, aY] = R((-hx * g0.w) / 2, (-eh * g0.h) / 2);
        const [dX, dY] = R((hx * g1.w) / 2, (eh * g1.h) / 2);
        const cx = g0.cx + aX + dX;
        const cy = g0.cy + aY + dY;
        live(
          withBox(el1, {
            ...el1.box,
            x: x0 + ((cx - g1.cx) / W) * 100,
            y: y0 + ((cy - g1.cy) / H) * 100,
          }),
        );
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (!started) return;
        setActive(null);
        setGuides({ v: [], h: [] });
        const dropShape = target?.getAttribute('data-path');
        setTarget(null);
        if (dropShape) {
          latest.current.onDropOnShape?.(p, dropShape, lastPt);
          // The picture stays where it was dropped; the click that ends the drag is eaten below.
        }
        // Dropped on top of another element: slide into the nearest free space (hold Alt to overlap on purpose).
        // Inserted elements (shapes behind cards, labels on pictures) overlap on purpose: never pushed.
        // Whole cards too: a resized card overlaps its neighbours on purpose.
        if (
          kind === 'move' &&
          !dropShape &&
          !free &&
          obstacles.length &&
          !p.startsWith('_free.') &&
          !node.hasAttribute('data-item')
        ) {
          const spot = freeSpot(relRect(node, slide.getBoundingClientRect()), obstacles, W, H, W * 0.012);
          if (spot && (spot[0] || spot[1])) {
            node.classList.add('is-settling');
            setTimeout(() => node.classList.remove('is-settling'), 280);
            live(
              withBox(el0, {
                ...lastBox,
                x: (lastBox.x ?? 0) + (spot[0] / W) * 100,
                y: (lastBox.y ?? 0) + (spot[1] / H) * 100,
              }),
            );
          }
        }
        // The click that ends a drag must not reach the slide (it would deselect).
        const eat = (ce: MouseEvent) => {
          ce.stopPropagation();
          ce.preventDefault();
        };
        window.addEventListener('click', eat, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 0);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    }
  };

  if (!path || !element || !geo) return null;
  const wide = geo.W >= BOX_MIN_WIDTH && !locked;
  const rot = element.box?.rotate ?? 0;
  const handles =
    sizedByBox(element)
      ? HANDLES_SHAPE
      : scaled(element, path)
        ? HANDLES_S
        : HANDLES_W;
  const start = (kind: GestureKind) => (e: RPointerEvent<HTMLElement>) => startRef.current(kind, e, path);

  /** The double-click landed on a side handle, or within a few px of the box's left / right edge. */
  const onSideEdge = (e: RMouseEvent<HTMLElement>) => {
    const t = e.target as HTMLElement;
    if (t.classList.contains('xf-h')) return t.classList.contains('e') || t.classList.contains('w');
    // The frame turns with the element: measure the pointer along the box's own x axis.
    const r = e.currentTarget.getBoundingClientRect();
    const th = (rot * Math.PI) / 180;
    const lx = (e.clientX - (r.left + r.width / 2)) * Math.cos(th) + (e.clientY - (r.top + r.height / 2)) * Math.sin(th);
    return Math.abs(lx) >= e.currentTarget.offsetWidth / 2 - EDGE_HIT_PX;
  };

  /** Width hugs the text (one line, like Figma's auto width); the text stays where it is on screen. */
  const fitWidth = () => {
    const slide = slideRef.current;
    const node = slide && findNode(slide, path);
    const el0 = latest.current.getEl(path);
    if (!slide || !node || !el0 || el0.kind !== 'text') return;
    const g0 = measure(slide, path, el0.box);
    if (!g0) return;
    // Where the text itself is now (centered text sits in the middle of a wide box, etc.).
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = Array.from(range.getClientRects()).filter((q) => q.width > 0);
    const s0 = slide.getBoundingClientRect();
    const textCx = rects.length
      ? (Math.min(...rects.map((q) => q.left)) + Math.max(...rects.map((q) => q.right))) / 2 - s0.left
      : g0.cx;
    // The text's natural width: lay it out at max-content for a moment.
    const keep = { width: node.style.width, maxWidth: node.style.maxWidth, minWidth: node.style.minWidth };
    node.style.setProperty('width', 'max-content', 'important');
    node.style.setProperty('max-width', 'none', 'important');
    node.style.setProperty('min-width', '0', 'important');
    const natural = node.offsetWidth;
    Object.assign(node.style, keep);
    // Box widths are % of the slide's own (unscaled) width, like the resize handles write them.
    const Wl = slide.offsetWidth || g0.W;
    const w = (Math.ceil(natural - chrome(node)) / Wl) * 100;
    if (!Number.isFinite(w) || w <= 0) return;
    latest.current.onStart();
    const b0 = el0.box ?? {};
    const el1 = withBox(el0, { ...b0, w });
    flushSync(() => latest.current.onLive(path, el1));
    // Put the box's center where the text's center was (vertical: where the box's center was).
    const g1 = measure(slide, path, el1.box);
    if (!g1) return;
    flushSync(() =>
      latest.current.onLive(
        path,
        withBox(el1, {
          ...el1.box,
          x: (b0.x ?? 0) + ((textCx - g1.cx) / g0.W) * 100,
          y: (b0.y ?? 0) + ((g0.cy - g1.cy) / g0.H) * 100,
        }),
      ),
    );
  };

  return (
    <div
      className={cls(
        'xf',
        typing && 'is-typing',
        locked && 'is-locked',
        isItem && 'is-item',
        active && `is-${active === 'move' || active === 'rotate' ? active : 'resize'}`,
      )}
      aria-hidden
    >
      {members.map((m, i) => (
        <span
          key={`m${i}`}
          className="xf-member"
          style={{ left: m.cx - m.w / 2, top: m.cy - m.h / 2, width: m.w, height: m.h }}
        />
      ))}
      {guides.v.map((x) => (
        <span key={`v${x}`} className="xf-guide v" style={{ left: x }} />
      ))}
      {guides.h.map((y) => (
        <span key={`h${y}`} className="xf-guide h" style={{ top: y }} />
      ))}
      <div
        className="xf-box"
        style={{
          left: geo.cx - geo.w / 2,
          top: geo.cy - geo.h / 2,
          width: geo.w,
          height: geo.h,
          rotate: `${rot}deg`,
        }}
        onPointerDown={wide && !typing ? start('move') : undefined}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (locked) return;
          // Figma-style: double-click a side handle or edge of a text box = width fits the text.
          if (element.kind === 'text' && wide && onSideEdge(e)) fitWidth();
          else if (element.kind === 'text') onTypeAt(path, { x: e.clientX, y: e.clientY });
          // A shape takes text: double-click types into it.
          else if (element.kind === 'shape' && element.shape !== 'line')
            onTypeAt(`${path}.text`, { x: e.clientX, y: e.clientY });
          // A table: double-click types into the cell under the pointer.
          else if (element.kind === 'table') onTypeAt(path, { x: e.clientX, y: e.clientY });
          // Interactive HTML: double-click = try it here.
          else if (element.kind === 'widget') onTypeAt(path, { x: e.clientX, y: e.clientY });
        }}
      >
        {wide && !typing && (
          <>
            {handles.map((h) => (
              <span key={h} className={`xf-h ${h}`} onPointerDown={start(h)} />
            ))}
            <span className="xf-rot" onPointerDown={start('rotate')} title="Rotate (Shift: 15° steps)" />
            {active === 'rotate' && <span className="xf-read">{Math.round(rot)}°</span>}
          </>
        )}
      </div>
    </div>
  );
}
