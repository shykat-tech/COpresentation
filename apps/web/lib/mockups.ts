'use client';

import { useEffect, useState } from 'react';
import type { MockupItem } from '@pm-deck/shared';
import { api } from './api';

// ---------- Finding the screen in a photo ----------

export interface ScreenGuess {
  /** Screen corners as fractions of the photo: top-left, top-right, bottom-right, bottom-left. */
  quad: [number, number][];
  /** false = no see-through area found; `quad` is a starting rectangle to place by hand. */
  found: boolean;
}

/** Analysed at most this many pixels wide or tall (enough for corners within ~0.2%). */
const DETECT_MAX = 640;

/**
 * The see-through screen of a mockup photo: the largest transparent area that doesn't touch the photo's edge (a
 * cut-out device on a transparent background still has its screen as an inner hole), else the largest one.
 * Its four corners: the two points farthest apart (one diagonal), then the farthest point on each side of that
 * line (the other two corners). Works for any rotation; ordered clockwise from the top-left.
 */
export function findScreen(img: HTMLImageElement): ScreenGuess {
  const fallback: ScreenGuess = {
    quad: [
      [0.3, 0.25],
      [0.7, 0.25],
      [0.7, 0.75],
      [0.3, 0.75],
    ],
    found: false,
  };
  const scale = Math.min(1, DETECT_MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const W = Math.max(1, Math.round(img.naturalWidth * scale));
  const H = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return fallback;
  g.drawImage(img, 0, 0, W, H);
  const alpha = g.getImageData(0, 0, W, H).data;
  const clear = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) clear[i] = alpha[i * 4 + 3] < 128 ? 1 : 0;

  // Connected transparent areas (4-neighbour flood fill).
  const label = new Int32Array(W * H).fill(-1);
  const stack = new Int32Array(W * H);
  type Area = { id: number; count: number; edge: boolean };
  const areas: Area[] = [];
  for (let start = 0; start < W * H; start++) {
    if (!clear[start] || label[start] >= 0) continue;
    const area: Area = { id: areas.length, count: 0, edge: false };
    let top = 0;
    stack[top++] = start;
    label[start] = area.id;
    while (top) {
      const i = stack[--top];
      area.count++;
      const x = i % W;
      const y = (i - x) / W;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) area.edge = true;
      const next = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
      for (const n of next) {
        if (n >= 0 && clear[n] && label[n] < 0) {
          label[n] = area.id;
          stack[top++] = n;
        }
      }
    }
    areas.push(area);
  }
  const min = W * H * 0.004;
  const pick =
    areas.filter((a) => !a.edge && a.count >= min).sort((a, b) => b.count - a.count)[0] ??
    areas.filter((a) => a.count >= min && a.count < W * H * 0.9).sort((a, b) => b.count - a.count)[0];
  if (!pick) return fallback;

  // The area's outline points (pixels with a neighbour outside it) are enough for the corners.
  const pts: [number, number][] = [];
  for (let i = 0; i < W * H; i++) {
    if (label[i] !== pick.id) continue;
    const x = i % W;
    const y = (i - x) / W;
    const out = (n: number) => n < 0 || label[n] !== pick.id;
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1 || out(i - 1) || out(i + 1) || out(i - W) || out(i + W))
      pts.push([x + 0.5, y + 0.5]);
  }
  if (pts.length < 4) return fallback;
  // Farthest pair: from any point, the farthest one is an end of the diameter; from it, the other end.
  const far = (from: [number, number]) =>
    pts.reduce((best, p) => ((p[0] - from[0]) ** 2 + (p[1] - from[1]) ** 2 > (best[0] - from[0]) ** 2 + (best[1] - from[1]) ** 2 ? p : best), pts[0]);
  const a = far(far(pts[0]));
  const c = far(a);
  // Farthest point on each side of the diagonal a–c.
  const side = (p: [number, number]) => (c[0] - a[0]) * (p[1] - a[1]) - (c[1] - a[1]) * (p[0] - a[0]);
  let b = a;
  let d = a;
  let bs = 0;
  let ds = 0;
  for (const p of pts) {
    const s = side(p);
    if (s > bs) [bs, b] = [s, p];
    if (s < ds) [ds, d] = [s, p];
  }
  if (!bs || !ds) return fallback;
  const rough = orderCorners([a, b, c, d]);
  const quad = refineCorners(rough, pts) ?? rough;
  return { quad: quad.map(([x, y]) => [x / W, y / H] as [number, number]), found: true };
}

/**
 * Screens with rounded corners (phones, tablets): the farthest points sit on the curve, inside the real corner.
 * Fit a straight line through the middle part of each side's outline and take where neighbouring sides cross.
 */
function refineCorners(q: [number, number][], pts: [number, number][]): [number, number][] | null {
  const lines: { px: number; py: number; dx: number; dy: number }[] = [];
  for (let s = 0; s < 4; s++) {
    const [ax, ay] = q[s];
    const [bx, by] = q[(s + 1) % 4];
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 4) return null;
    const ux = (bx - ax) / len;
    const uy = (by - ay) / len;
    // Outward normal of this side (away from the screen's middle).
    const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4;
    const cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    let nx = uy;
    let ny = -ux;
    if ((ax - cx) * nx + (ay - cy) * ny < 0) [nx, ny] = [-nx, -ny];
    // Outline points near this side, away from both corners (middle 15–85%); per slice along the side only the
    // outermost one, so cut-outs inside the screen (a phone's camera pill) don't pull the line inwards.
    const BINS = 48;
    const best: ([number, number] | null)[] = Array(BINS).fill(null);
    const bestOff = Array(BINS).fill(-Infinity);
    for (const pt of pts) {
      const [x, y] = pt;
      const t = ((x - ax) * ux + (y - ay) * uy) / len;
      const off = (x - ax) * nx + (y - ay) * ny;
      if (t <= 0.15 || t >= 0.85 || Math.abs(off) > Math.max(3, len * 0.08)) continue;
      const bin = Math.min(BINS - 1, Math.floor(((t - 0.15) / 0.7) * BINS));
      if (off > bestOff[bin]) {
        bestOff[bin] = off;
        best[bin] = pt;
      }
    }
    const near = best.filter((p): p is [number, number] => !!p);
    if (near.length < 6) return null;
    // Total least squares: the line through the mean along the main direction.
    const mx = near.reduce((t, p) => t + p[0], 0) / near.length;
    const my = near.reduce((t, p) => t + p[1], 0) / near.length;
    let sxx = 0, sxy = 0, syy = 0;
    for (const [x, y] of near) {
      sxx += (x - mx) ** 2;
      sxy += (x - mx) * (y - my);
      syy += (y - my) ** 2;
    }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    lines.push({ px: mx, py: my, dx: Math.cos(ang), dy: Math.sin(ang) });
  }
  const out: [number, number][] = [];
  for (let s = 0; s < 4; s++) {
    // Corner s joins side s-1 (ending at it) and side s (starting at it).
    const l1 = lines[(s + 3) % 4];
    const l2 = lines[s];
    const den = l1.dx * l2.dy - l1.dy * l2.dx;
    if (Math.abs(den) < 1e-6) return null;
    const t = ((l2.px - l1.px) * l2.dy - (l2.py - l1.py) * l2.dx) / den;
    const p: [number, number] = [l1.px + t * l1.dx, l1.py + t * l1.dy];
    // A crossing far from the rough corner means the fit went wrong: keep the rough ones.
    if (Math.hypot(p[0] - q[s][0], p[1] - q[s][1]) > Math.hypot(q[2][0] - q[0][0], q[2][1] - q[0][1]) * 0.15) return null;
    out.push(p);
  }
  return out;
}

/** Clockwise (on screen) from the corner nearest the photo's top-left. */
export function orderCorners(q: [number, number][]): [number, number][] {
  const cx = q.reduce((t, p) => t + p[0], 0) / 4;
  const cy = q.reduce((t, p) => t + p[1], 0) / 4;
  const sorted = [...q].sort((p, r) => Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(r[1] - cy, r[0] - cx));
  const first = sorted.reduce((best, p, i) => (p[0] + p[1] < sorted[best][0] + sorted[best][1] ? i : best), 0);
  return [...sorted.slice(first), ...sorted.slice(0, first)];
}

/** The screen's top edge moves to the next side (a photo where the device is turned). */
export const turnCorners = (q: [number, number][]): [number, number][] => [q[3], q[0], q[1], q[2]];

// ---------- A sample screen for previews ----------

/** A made-up website screen (SVG data URL) at the given width / height ratio, to try mockups with. */
export function sampleScreen(ratio: number): string {
  const w = 1000;
  const h = Math.round(w / ratio);
  const tall = ratio < 0.9;
  const pad = tall ? 70 : 60;
  const title = tall ? 82 : 64;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f5c66b"/><stop offset="1" stop-color="#e2725b"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="#f6f5f2"/>
<rect x="${pad}" y="${pad * 0.7}" width="${tall ? 150 : 120}" height="${tall ? 34 : 26}" rx="6" fill="#1b1b1f"/>
${tall ? `<rect x="${w - pad - 56}" y="${pad * 0.7}" width="56" height="34" rx="6" fill="#1b1b1f" opacity=".15"/>` : [0, 1, 2, 3].map((i) => `<rect x="${w - pad - 420 + i * 110}" y="${pad * 0.7 + 6}" width="80" height="14" rx="7" fill="#1b1b1f" opacity=".2"/>`).join('')}
<rect x="${pad}" y="${pad * 2.2}" width="${w * (tall ? 0.8 : 0.5)}" height="${title}" rx="10" fill="#1b1b1f"/>
<rect x="${pad}" y="${pad * 2.2 + title * 1.3}" width="${w * (tall ? 0.6 : 0.36)}" height="${title}" rx="10" fill="#1b1b1f"/>
<rect x="${pad}" y="${pad * 2.2 + title * 2.9}" width="${w * (tall ? 0.7 : 0.42)}" height="18" rx="9" fill="#1b1b1f" opacity=".25"/>
<rect x="${pad}" y="${pad * 2.2 + title * 2.9 + 32}" width="${w * (tall ? 0.5 : 0.3)}" height="18" rx="9" fill="#1b1b1f" opacity=".25"/>
<rect x="${pad}" y="${pad * 2.2 + title * 2.9 + 80}" width="${tall ? 260 : 190}" height="${tall ? 70 : 54}" rx="${tall ? 35 : 27}" fill="url(#g)"/>
<rect x="${tall ? pad : w * 0.6}" y="${tall ? pad * 2.2 + title * 2.9 + 200 : pad * 2}" width="${tall ? w - pad * 2 : w * 0.4 - pad}" height="${tall ? h - (pad * 2.2 + title * 2.9 + 200) - pad : h - pad * 3.2}" rx="22" fill="url(#g)" opacity=".9"/>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// ---------- The library, loaded once per page ----------

let cache: Promise<MockupItem[]> | null = null;
let listeners: ((list: MockupItem[]) => void)[] = [];

/** The shared mockup library (null while loading); one request per page, refreshed after edits. */
export function useMockupLibrary(enabled = true): MockupItem[] | null {
  const [list, setList] = useState<MockupItem[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    cache ??= api.listMockups().catch(() => {
      cache = null;
      return [];
    });
    let live = true;
    void cache.then((l) => live && setList(l));
    const on = (l: MockupItem[]) => setList(l);
    listeners.push(on);
    return () => {
      live = false;
      listeners = listeners.filter((f) => f !== on);
    };
  }, [enabled]);
  return list;
}

/** After a change on the Mockups page: everyone using the library sees the new list. */
export function setMockupLibrary(list: MockupItem[]) {
  cache = Promise.resolve(list);
  listeners.forEach((f) => f(list));
}
