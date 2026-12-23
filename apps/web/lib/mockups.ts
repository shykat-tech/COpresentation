'use client';

import { useEffect, useState } from 'react';
import type { MockupDevice, MockupItem } from '@pm-deck/shared';
import { api } from './api';
import { useKept } from './deleteLater';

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
  const all = findScreens(img);
  return { quad: all.quads[0], found: all.found };
}

/**
 * Every see-through screen of a mockup photo (a laptop and a phone side by side), largest first: inner transparent
 * areas at least 1/25 the size of the largest that are screen-shaped. Same corner finding as `findScreen`.
 */
export function findScreens(img: HTMLImageElement): { quads: [number, number][][]; found: boolean } {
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
  if (!g) return { quads: [fallback.quad], found: false };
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
  const inner = areas.filter((a) => !a.edge && a.count >= min).sort((a, b) => b.count - a.count);
  const picks = inner.length
    ? inner.filter((a) => a.count >= inner[0].count / 25).slice(0, 8)
    : areas.filter((a) => a.count >= min && a.count < W * H * 0.9).sort((a, b) => b.count - a.count).slice(0, 1);
  // A screen fills the four-cornered shape around it (a gap between a laptop's lid and base doesn't): the largest
  // area always counts, smaller ones only when they are screen-shaped.
  const quadArea = (q: [number, number][]) =>
    Math.abs(q.reduce((t, p, i) => t + p[0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * p[1], 0)) / 2;
  const quads: [number, number][][] = [];
  picks.forEach((a, i) => {
    const q = cornersOf(a.id);
    if (!q) return;
    const fill = a.count / Math.max(1, quadArea(q.map(([x, y]) => [x * W, y * H] as [number, number])));
    if (i === 0 || (fill > 0.85 && fill < 1.15)) quads.push(q);
  });
  return quads.length ? { quads: quads.slice(0, 6), found: true } : { quads: [fallback.quad], found: false };

  function cornersOf(id: number): [number, number][] | null {
  const pick = { id };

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
  if (pts.length < 4) return null;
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
  if (!bs || !ds) return null;
  const rough = orderCorners([a, b, c, d]);
  const quad = refineCorners(rough, pts) ?? rough;
  return quad.map(([x, y]) => [x / W, y / H] as [number, number]);
  }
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

// ---------- A photo whose screen isn't see-through (AI finds it, the editor erases it) ----------

/** The photo as Claude sees it: a JPEG at most 1568 px on its long side (Claude's own working size), with that size. */
export function photoForAi(img: HTMLImageElement): { image: string; width: number; height: number } {
  const k = Math.min(1, 1568 / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * k));
  const height = Math.max(1, Math.round(img.naturalHeight * k));
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; // see-through parts (a cut-out device) on white, as a JPEG can't keep them
  g.fillRect(0, 0, width, height);
  g.drawImage(img, 0, 0, width, height);
  return { image: c.toDataURL('image/jpeg', 0.9), width, height };
}

/**
 * Snap a rough screen outline (Claude's corners) to the screen's real edges. For each side: along its middle part,
 * look a little in and out across it for the strongest change of color (the screen meeting the bezel), preferring
 * spots near the rough line; fit a straight line through those (dropping outliers) and take where neighbouring
 * sides cross. A side with no clear edge keeps the rough line. Corners as fractions of the photo.
 */
export function snapScreen(img: HTMLImageElement, rough: [number, number][]): [number, number][] {
  const k = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
  const W = Math.max(1, Math.round(img.naturalWidth * k));
  const H = Math.max(1, Math.round(img.naturalHeight * k));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return rough;
  g.drawImage(img, 0, 0, W, H);
  const px = g.getImageData(0, 0, W, H).data;
  const at = (x: number, y: number): [number, number, number] => {
    const xi = Math.min(W - 1, Math.max(0, Math.round(x)));
    const yi = Math.min(H - 1, Math.max(0, Math.round(y)));
    const i = (yi * W + xi) * 4;
    return [px[i], px[i + 1], px[i + 2]];
  };
  const q = rough.map(([x, y]) => [x * W, y * H] as [number, number]);
  const diag = Math.hypot(q[2][0] - q[0][0], q[2][1] - q[0][1]);
  const reach = Math.max(4, diag * 0.03);
  const cx = q.reduce((t, p) => t + p[0], 0) / 4;
  const cy = q.reduce((t, p) => t + p[1], 0) / 4;

  type Line = { px: number; py: number; dx: number; dy: number };
  const fit = (pts: [number, number][]): Line => {
    const mx = pts.reduce((t, p) => t + p[0], 0) / pts.length;
    const my = pts.reduce((t, p) => t + p[1], 0) / pts.length;
    let sxx = 0, sxy = 0, syy = 0;
    for (const [x, y] of pts) {
      sxx += (x - mx) ** 2;
      sxy += (x - mx) * (y - my);
      syy += (y - my) ** 2;
    }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    return { px: mx, py: my, dx: Math.cos(ang), dy: Math.sin(ang) };
  };
  const dist = (l: Line, [x, y]: [number, number]) => Math.abs((x - l.px) * l.dy - (y - l.py) * l.dx);

  const lines: Line[] = [];
  for (let s = 0; s < 4; s++) {
    const [ax, ay] = q[s];
    const [bx, by] = q[(s + 1) % 4];
    const len = Math.hypot(bx - ax, by - ay);
    const ux = (bx - ax) / (len || 1);
    const uy = (by - ay) / (len || 1);
    let nx = uy;
    let ny = -ux;
    if ((ax - cx) * nx + (ay - cy) * ny < 0) [nx, ny] = [-nx, -ny];
    const hits: [number, number][] = [];
    const SAMPLES = 48;
    for (let i = 0; i < SAMPLES; i++) {
      const t = 0.12 + (0.76 * i) / (SAMPLES - 1);
      const bx0 = ax + (bx - ax) * t;
      const by0 = ay + (by - ay) * t;
      // Edge strength across the side, from inside the screen (negative) to outside.
      const offs: number[] = [];
      const score: number[] = [];
      for (let o = -reach; o <= reach; o += 0.5) {
        const a1 = at(bx0 + (o - 1.5) * nx, by0 + (o - 1.5) * ny);
        const a2 = at(bx0 + (o + 1.5) * nx, by0 + (o + 1.5) * ny);
        const grad = Math.hypot(a1[0] - a2[0], a1[1] - a2[1], a1[2] - a2[2]);
        offs.push(o);
        score.push(grad * (1 - (0.45 * Math.abs(o)) / reach));
      }
      const best = Math.max(...score);
      if (best <= 24) continue;
      // Of the strong edges here, the innermost: the screen meets the bezel before the bezel meets the body or
      // the background (a thin bezel puts both edges close together).
      let pick = -1;
      for (let k = 1; k < score.length - 1; k++) {
        if (score[k] >= best * 0.6 && score[k] >= score[k - 1] && score[k] >= score[k + 1]) {
          pick = k;
          break;
        }
      }
      if (pick < 0) pick = score.indexOf(best);
      hits.push([bx0 + offs[pick] * nx, by0 + offs[pick] * ny]);
    }
    const roughLine: Line = { px: ax, py: ay, dx: ux, dy: uy };
    if (hits.length < 10) {
      lines.push(roughLine);
      continue;
    }
    // The line most of the edge points agree on (a camera notch or a reflection along part of the side is outvoted),
    // then a straight fit through just those.
    const tol = Math.max(1, diag * 0.002);
    let bestIn: [number, number][] = [];
    for (let it = 0; it < 160; it++) {
      const p1 = hits[(it * 7) % hits.length];
      const p2 = hits[(it * 13 + 5) % hits.length];
      if (p1 === p2) continue;
      const l: Line = { px: p1[0], py: p1[1], dx: 0, dy: 0 };
      const d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      if (d < len * 0.25) continue;
      l.dx = (p2[0] - p1[0]) / d;
      l.dy = (p2[1] - p1[1]) / d;
      const inl = hits.filter((p) => dist(l, p) <= tol);
      if (inl.length > bestIn.length) bestIn = inl;
    }
    if (bestIn.length < Math.max(8, hits.length * 0.4)) {
      lines.push(roughLine);
      continue;
    }
    const line = fit(bestIn);
    // An edge that turned well away from the rough side is something else (a reflection, a shadow).
    const turn = Math.abs(line.dx * uy - line.dy * ux);
    lines.push(turn > 0.12 ? roughLine : line);
  }
  const out: [number, number][] = [];
  for (let s = 0; s < 4; s++) {
    const l1 = lines[(s + 3) % 4];
    const l2 = lines[s];
    const den = l1.dx * l2.dy - l1.dy * l2.dx;
    let p: [number, number] = q[s];
    if (Math.abs(den) > 1e-6) {
      const t = ((l2.px - l1.px) * l2.dy - (l2.py - l1.py) * l2.dx) / den;
      const cand: [number, number] = [l1.px + t * l1.dx, l1.py + t * l1.dy];
      if (Math.hypot(cand[0] - q[s][0], cand[1] - q[s][1]) <= diag * 0.06) p = cand;
    }
    out.push([p[0] / W, p[1] / H]);
  }
  return out;
}

/**
 * The photo with its screen erased to transparent (the outline grown by a hair so no rim of the old screen stays).
 * maxSide = a smaller copy for previews; leave it out for the full-size picture that is saved.
 */
export function eraseScreen(
  img: HTMLImageElement,
  screens: { quad: [number, number][]; device?: MockupDevice; ratio?: number }[],
  opts: { maxSide?: number } = {},
): Promise<Blob> {
  const maxSide = opts.maxSide;
  const k = maxSide ? Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight)) : 1;
  const W = Math.max(1, Math.round(img.naturalWidth * k));
  const H = Math.max(1, Math.round(img.naturalHeight * k));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0, W, H);
  g.globalCompositeOperation = 'destination-out';
  for (const sc of screens) cutScreen(g, W, H, sc);
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the picture'))), 'image/png'),
  );
}

/** Erase one screen: its outline drawn in the screen's own flat space and laid onto the photo through its corners. */
function cutScreen(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  opts: { quad: [number, number][]; device?: MockupDevice; ratio?: number },
) {
  const pts = opts.quad.map(([x, y]) => [x * W, y * H] as [number, number]);
  const mx = pts.reduce((t, p) => t + p[0], 0) / 4;
  const my = pts.reduce((t, p) => t + p[1], 0) / 4;
  // The screen's outline drawn in the screen's own flat space (a rounded rectangle, rounder for phones) and laid
  // onto the photo through the same perspective as the corners.
  const ratio = opts.ratio && opts.ratio > 0 ? opts.ratio : 1;
  const R = SCREEN_RADIUS[opts.device ?? 'other'];
  const ru = Math.min(0.5, R);
  const rv = Math.min(0.5, R * ratio);
  const map = homography(pts);
  const outline: [number, number][] = [];
  const arc = (cu: number, cv: number, a0: number) => {
    for (let k = 0; k <= 10; k++) {
      const a = a0 + (k / 10) * (Math.PI / 2);
      outline.push(map(cu + Math.cos(a) * ru, cv + Math.sin(a) * rv));
    }
  };
  arc(ru, rv, Math.PI); // top-left
  arc(1 - ru, rv, -Math.PI / 2); // top-right
  arc(1 - ru, 1 - rv, 0); // bottom-right
  arc(ru, 1 - rv, Math.PI / 2); // bottom-left
  g.beginPath();
  outline.forEach(([x, y], i) => {
    // grown by a hair so no rim of the old screen stays
    const d = Math.hypot(x - mx, y - my) || 1;
    const gx = x + ((x - mx) / d) * 1.2;
    const gy = y + ((y - my) / d) * 1.2;
    if (i) g.lineTo(gx, gy);
    else g.moveTo(gx, gy);
  });
  g.closePath();
  g.fill();
}

/** How round a screen's corners are, as a share of its width. */
const SCREEN_RADIUS: Record<MockupDevice, number> = {
  phone: 0.13,
  tablet: 0.045,
  watch: 0.22,
  laptop: 0.012,
  desktop: 0.004,
  other: 0.02,
};

/** The perspective map from the unit square (u right, v down) onto a quad given clockwise from its top-left. */
function homography(q: [number, number][]): (u: number, v: number) => [number, number] {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / den;
  const h = (dx1 * sy - sx * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = x0;
  const d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, f = y0;
  return (u, v) => {
    const w = g * u + h * v + 1;
    return [(a * u + b * v + c) / w, (d * u + e * v + f) / w];
  };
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
  return useKept('mockup', list);
}

/** After a change on the Mockups page: everyone using the library sees the new list. */
export function setMockupLibrary(list: MockupItem[]) {
  cache = Promise.resolve(list);
  listeners.forEach((f) => f(list));
}
