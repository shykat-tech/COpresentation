'use client';

import { useEffect, useRef } from 'react';
import { useTheme } from '@/lib/theme';
import { CO_PATH } from './CodesignMark';

/**
 * The sign-in screen's picture: a few thousand points that stand as the CO mark, then rearrange into what the
 * tool makes (a slide, a chart, an app). They move out of the pointer's way, lean with it, and a click sends a
 * ripple through and brings the next shape. Plain 2D canvas: no library, nothing to download.
 *
 * Paused while the tab is hidden; with reduced motion it stands still and a click simply shows the next shape.
 */

/** Shapes are drawn in a 160 × 100 box, layer by layer; every layer is filled with points. */
interface Layer {
  draw: (c: CanvasRenderingContext2D) => void;
  /** Blue instead of the text color. */
  accent?: boolean;
  /** Depth: nearer layers move more when the shape leans. */
  z?: number;
}

const box = (x: number, y: number, w: number, h: number, r = 1.5) => (c: CanvasRenderingContext2D) => {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
};
const frame = (x: number, y: number, w: number, h: number, r: number, line = 1.8) => (c: CanvasRenderingContext2D) => {
  c.lineWidth = line;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.stroke();
};
/** Leaves room for something that stands in front. */
const clear = (x: number, y: number, w: number, h: number, r: number) => (c: CanvasRenderingContext2D) => {
  c.globalCompositeOperation = 'destination-out';
  box(x, y, w, h, r)(c);
  c.globalCompositeOperation = 'source-over';
};
const all = (...draws: Layer['draw'][]) => (c: CanvasRenderingContext2D) => draws.forEach((d) => d(c));

const SHAPES: Layer[][] = [
  // The CO mark
  [
    {
      draw: (c) => {
        c.translate(7, 13);
        c.scale(2, 2);
        c.fill(new Path2D(CO_PATH));
      },
    },
  ],
  // A slide: title, text, a picture with a hill and a sun
  [
    { draw: frame(4, 7, 152, 86, 5), z: -10 },
    { draw: all(box(16, 24, 54, 9), box(16, 38, 40, 9)), z: 8 },
    { draw: all(box(16, 58, 48, 2.6), box(16, 65, 52, 2.6), box(16, 72, 34, 2.6)), z: 2 },
    {
      draw: (c) => {
        c.save();
        c.beginPath();
        c.roundRect(84, 20, 60, 60, 4);
        c.clip();
        c.beginPath();
        c.rect(84, 20, 60, 61);
        c.moveTo(136, 36);
        c.arc(129, 36, 7, 0, Math.PI * 2);
        c.moveTo(84, 72);
        c.lineTo(104, 46);
        c.lineTo(118, 63);
        c.lineTo(126, 54);
        c.lineTo(144, 74);
        c.lineTo(144, 81);
        c.lineTo(84, 81);
        c.closePath();
        c.fill('evenodd');
        c.restore();
      },
      accent: true,
      z: 16,
    },
  ],
  // A chart: bars growing, the last one ours, a line above them
  [
    { draw: box(10, 90, 140, 1.8), z: -6 },
    { draw: all(box(16, 68, 18, 18), box(43, 58, 18, 28), box(70, 50, 18, 36), box(97, 38, 18, 48)) },
    { draw: box(124, 24, 18, 62), accent: true, z: 12 },
    {
      draw: (c) => {
        c.lineWidth = 1.8;
        c.lineJoin = 'round';
        const pts = [[25, 54], [52, 43], [79, 36], [106, 22], [133, 9]];
        c.beginPath();
        pts.forEach(([x, y]) => c.lineTo(x, y));
        c.stroke();
        pts.forEach(([x, y]) => {
          c.beginPath();
          c.arc(x, y, 3.2, 0, Math.PI * 2);
          c.fill();
        });
      },
      z: 22,
    },
  ],
  // An app: the site in a browser, the phone in front
  [
    { draw: all(frame(6, 10, 118, 78, 5), box(6, 21, 118, 1.6, 0), box(12, 14.5, 3, 3, 1.5), box(18, 14.5, 3, 3, 1.5), box(24, 14.5, 3, 3, 1.5), clear(99, 17, 54, 84, 11)), z: -10 },
    { draw: all(box(16, 32, 44, 7), box(16, 43, 30, 7), box(16, 58, 24, 18, 3), box(45, 58, 24, 18, 3), box(74, 58, 20, 18, 3)), z: -2 },
    { draw: frame(104, 22, 44, 74, 8, 2.4), z: 20 },
    { draw: all(box(111, 32, 30, 24, 3), box(111, 78, 30, 9, 4.5)), accent: true, z: 26 },
    { draw: all(box(111, 61, 24, 3), box(111, 68, 17, 3)), z: 22 },
  ],
];

/** Where a point stands in a shape: from the middle of the box, y down; `a` = 1 for blue. */
interface Spot {
  x: number;
  y: number;
  z: number;
  a: number;
}

/** Exactly `count` spots spread evenly over a shape, sorted left to right so changes sweep across. */
function spots(shape: Layer[], count: number): { list: Spot[]; gap: number } {
  const K = 5;
  const canvas = document.createElement('canvas');
  canvas.width = 160 * K;
  canvas.height = 100 * K;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  const masks = shape.map((layer) => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.setTransform(K, 0, 0, K, 0, 0);
    layer.draw(c);
    const px = c.getImageData(0, 0, canvas.width, canvas.height).data;
    let area = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] > 127) area++;
    return { layer, px, area };
  });
  const area = masks.reduce((n, m) => n + m.area, 0);
  const fill = (gap: number) => {
    const out: Spot[] = [];
    for (const { layer, px } of masks) {
      let row = 0;
      for (let y = gap / 2; y < canvas.height; y += gap * 0.866, row++) {
        for (let x = row % 2 ? gap : gap / 2; x < canvas.width; x += gap) {
          if (px[(Math.floor(y) * canvas.width + Math.floor(x)) * 4 + 3] > 127)
            out.push({ x: x / K - 80, y: y / K - 50, z: layer.z ?? 0, a: layer.accent ? 1 : 0 });
        }
      }
    }
    return out;
  };
  // As tight as `count` allows: the pattern has no holes, and the few points left over double up on others.
  let gap = Math.sqrt(area / count / 0.866) * 0.94;
  let list = fill(gap);
  while (list.length > count) list = fill((gap *= 1.004));
  const enough = list.length;
  for (let i = 0; list.length < count; i++) list.push({ ...list[(i * 37) % enough] });
  list.sort((p, q) => p.x + p.y * 0.35 - (q.x + q.y * 0.35));
  return { list, gap: gap / K };
}

const HOLD = 6500; // ms a shape stands before the next one comes by itself

export function PointsCanvas({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [theme] = useTheme();
  const redraw = useRef<() => void>(undefined);

  // The colors come from the page, so light and dark follow.
  const colors = useRef({ fg: '#ececee', accent: '#f2f2f0' });
  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    colors.current = {
      fg: css.getPropertyValue('--ui-fg').trim() || '#ececee',
      accent: css.getPropertyValue('--ui-primary').trim() || '#f2f2f0',
    };
    redraw.current?.();
  }, [theme]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const count = window.innerWidth < 760 ? 1300 : 2800;
    const shapes = SHAPES.map((s) => spots(s, count));

    const x = new Float32Array(count);
    const y = new Float32Array(count);
    const vx = new Float32Array(count);
    const vy = new Float32Array(count);
    const blue = new Float32Array(count);
    const wait = new Float32Array(count); // ms until this point sets off for its new spot
    const from = new Uint8Array(count); // the shape it belongs to at the moment
    const own = Float32Array.from({ length: count }, () => Math.random());

    let w = 0;
    let h = 0;
    let unit = 1;
    let shape = 0;
    let since = 0;
    let size = shapes[0].gap;
    const mouse = { x: -9999, y: -9999, on: false };
    const lean = { x: 0, y: 0 };
    let waves: { x: number; y: number; r: number }[] = [];

    /** A spot on the screen: the shape leans toward the pointer, nearer layers more. */
    const place = (s: Spot) => {
      const cy = Math.cos(lean.x), sy = Math.sin(lean.x);
      const cx = Math.cos(lean.y), sx = Math.sin(lean.y);
      const px = s.x * cy + s.z * sy;
      const pz = s.z * cy - s.x * sy;
      const py = s.y * cx - pz * sx;
      const far = 1 + (pz * cx + s.y * sx) / 420;
      return [w / 2 + px * unit * far, h / 2 + py * unit * far] as const;
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const r = Math.max(0.7, size * unit * 0.31);
      for (const pass of [0, 1]) {
        ctx.fillStyle = pass ? colors.current.accent : colors.current.fg;
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          if (blue[i] > 0.5 !== !!pass) continue;
          // A point in a hurry is drawn a little smaller, so moving clouds stay light.
          const q = r * (1 - Math.min(0.45, Math.hypot(vx[i], vy[i]) * 0.02));
          ctx.moveTo(x[i] + q, y[i]);
          ctx.arc(x[i], y[i], q, 0, 6.2832);
        }
        ctx.fill();
      }
    };

    /** Everything in its place at once: the first frame, a resize, reduced motion. */
    const settle = () => {
      from.fill(shape);
      size = shapes[shape].gap;
      for (let i = 0; i < count; i++) {
        const s = shapes[shape].list[i];
        [x[i], y[i]] = place(s);
        vx[i] = vy[i] = wait[i] = 0;
        blue[i] = s.a;
      }
      draw();
    };

    const next = (cx?: number, cy?: number) => {
      shape = (shape + 1) % shapes.length;
      since = 0;
      if (still) return settle();
      for (let i = 0; i < count; i++)
        // From the click outward, or left to right when it changes by itself.
        wait[i] = cx === undefined || cy === undefined ? (i / count) * 700 + own[i] * 180 : Math.hypot(x[i] - cx, y[i] - cy) * 0.9 + own[i] * 90;
    };

    const step = (ms: number) => {
      const f = ms / 16.67;
      since += ms;
      if (since > HOLD && !mouse.on) next();
      lean.x += ((mouse.on ? (mouse.x / w - 0.5) * 0.55 : Math.sin(performance.now() / 4200) * 0.16) - lean.x) * 0.05 * f;
      lean.y += ((mouse.on ? (mouse.y / h - 0.5) * 0.35 : Math.cos(performance.now() / 5300) * 0.07) - lean.y) * 0.05 * f;
      size += (shapes[shape].gap - size) * 0.05 * f;
      const reach = Math.min(130, w * 0.18);
      for (const v of waves) v.r += 15 * f;
      waves = waves.filter((v) => v.r < Math.hypot(w, h));
      const drag = Math.pow(0.84, f);
      for (let i = 0; i < count; i++) {
        if (from[i] !== shape && (wait[i] -= ms) <= 0) from[i] = shape;
        const s = shapes[from[i]].list[i];
        const [tx, ty] = place(s);
        const pull = 0.018 + own[i] * 0.016;
        vx[i] += (tx - x[i]) * pull * f;
        vy[i] += (ty - y[i]) * pull * f;
        if (mouse.on) {
          const dx = x[i] - mouse.x, dy = y[i] - mouse.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < reach) {
            const push = (1 - d / reach) ** 2 * 5.5 * f;
            vx[i] += (dx / d) * push;
            vy[i] += (dy / d) * push;
          }
        }
        for (const v of waves) {
          const dx = x[i] - v.x, dy = y[i] - v.y;
          const d = Math.hypot(dx, dy) || 1;
          const near = 1 - Math.abs(d - v.r) / 46;
          if (near > 0) {
            vx[i] += (dx / d) * near * 2.6 * f;
            vy[i] += (dy / d) * near * 2.6 * f;
          }
        }
        vx[i] *= drag;
        vy[i] *= drag;
        x[i] += vx[i] * f;
        y[i] += vy[i] * f;
        blue[i] += (s.a - blue[i]) * 0.08 * f;
      }
    };

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      w = r.width;
      h = r.height;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      unit = Math.min((w * 0.76) / 160, (h * 0.68) / 100);
      settle();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();
    redraw.current = draw;

    // The first look: the mark gathers from a loose cloud.
    if (!still)
      for (let i = 0; i < count; i++) {
        const turn = own[i] * 6.2832;
        const out = Math.min(w, h) * (0.1 + 0.5 * own[(i * 7) % count]);
        x[i] += Math.cos(turn) * out;
        y[i] += Math.sin(turn) * out;
      }

    const at = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      mouse.x = e.clientX - r.left;
      mouse.y = e.clientY - r.top;
    };
    const move = (e: PointerEvent) => {
      at(e);
      mouse.on = true;
    };
    const leave = () => {
      mouse.on = false;
    };
    const click = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      const cx = e.clientX - r.left, cy = e.clientY - r.top;
      if (!still) waves.push({ x: cx, y: cy, r: 0 });
      next(cx, cy);
    };
    // A finger that lifts is gone; a mouse stays where it is.
    const up = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') leave();
    };
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerleave', leave);
    canvas.addEventListener('pointercancel', leave);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('click', click);

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const ms = Math.min(40, now - last);
      last = now;
      if (!document.hidden && w) {
        step(ms);
        draw();
      }
      raf = requestAnimationFrame(tick);
    };
    if (!still) raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      redraw.current = undefined;
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('pointercancel', leave);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('click', click);
    };
  }, []);

  return <canvas ref={ref} className={className} aria-hidden />;
}
