import type { TransitionKind } from '@pm-deck/shared';

/** Slide transitions PMs can pick, in picker order. */
export const TRANSITIONS: { value: TransitionKind; label: string; desc: string }[] = [
  { value: 'cut', label: 'Cut', desc: 'No animation' },
  { value: 'fade', label: 'Fade', desc: 'Soft cross-fade' },
  { value: 'push', label: 'Push', desc: 'Slides side by side' },
  { value: 'zoom', label: 'Zoom', desc: 'Zoom and blur through' },
  { value: 'dissolve', label: 'Dissolve', desc: 'Noise dissolve' },
  { value: 'liquid', label: 'Liquid wipe', desc: 'Wavy edge sweeps across' },
  { value: 'pixels', label: 'Pixels', desc: 'Blocks flip in' },
  { value: 'sort', label: 'Pixel sort', desc: 'Columns drip down' },
];

/** Transitions drawn with a mask (the incoming slide shows where the mask is on). */
export const MASK_TRANSITIONS = new Set<TransitionKind>(['dissolve', 'liquid', 'pixels', 'sort']);

export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// ---------- reveal fields: each pixel's reveal time, 0–1 ----------

function hash(x: number, y: number, seed: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
function valueNoise(x: number, y: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number, seed: number) {
  let v = 0;
  let amp = 0.5;
  for (let i = 0; i < 4; i++) {
    v += amp * valueNoise(x, y, seed + i * 13);
    x *= 2.03;
    y *= 2.03;
    amp *= 0.5;
  }
  return v;
}

interface Field {
  w: number;
  h: number;
  f: Float32Array;
  /** Width of the soft edge, in reveal time. */
  soft: number;
}

const FW = 192;
const FH = 108;

function makeField(kind: TransitionKind, dir: 1 | -1): Field {
  const seed = 17 + (dir > 0 ? 0 : 31);
  const w = FW;
  const h = FH;
  const f = new Float32Array(w * h);
  const cols = 80;
  const colRand = Array.from({ length: cols }, (_, i) => hash(i, 0, seed));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const ny = y / h;
      let v: number;
      if (kind === 'dissolve') v = fbm(nx * 6, ny * 3.4, seed);
      else if (kind === 'liquid') {
        const along = dir > 0 ? nx : 1 - nx;
        v = along * 0.74 + fbm(nx * 3, ny * 3.2, seed) * 0.2 + Math.sin(ny * 11 + seed) * 0.03;
      } else if (kind === 'pixels') v = hash(Math.floor(x / 12), Math.floor(y / 12), seed);
      else v = ny * 0.55 + colRand[Math.floor((x / w) * cols)] * 0.45; // sort
      f[y * w + x] = v;
    }
  }
  let min = Infinity;
  let max = -Infinity;
  for (const v of f) {
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  for (let i = 0; i < f.length; i++) f[i] = (f[i] - min) / (max - min || 1);
  const soft = kind === 'dissolve' ? 0.12 : kind === 'liquid' ? 0.05 : 0.02;
  return { w, h, f, soft };
}

/**
 * A transition's masks, drawn once and decoded up front. Building a new mask image every
 * frame made browsers flash the layer unmasked while each new image decoded; switching
 * between images that are already decoded doesn't.
 */
export interface MaskSet {
  inn: string[];
  out: string[];
  /** Kept so the decoded pictures stay in memory. */
  imgs: HTMLImageElement[];
}
const STEPS = 40;
const pending = new Map<string, Promise<MaskSet | null>>();
const ready = new Map<string, MaskSet>();
const maskKey = (kind: TransitionKind, dir: 1 | -1) => `${kind}:${dir}`;

/** The masks for a transition if they are ready, else null (prepareMasks makes them). */
export function readyMasks(kind: TransitionKind, dir: 1 | -1) {
  return ready.get(maskKey(kind, dir)) ?? null;
}

/** Draws and decodes a transition's masks in the background (a few ms per step, between frames). */
export function prepareMasks(kind: TransitionKind, dir: 1 | -1): Promise<MaskSet | null> {
  const key = maskKey(kind, dir);
  const known = pending.get(key);
  if (known) return known;
  const job = (async () => {
    const field = makeField(kind, dir);
    const c = document.createElement('canvas');
    c.width = field.w;
    c.height = field.h;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const img = ctx.createImageData(field.w, field.h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255;
    const draw = (p: number, inverse: boolean) => {
      const t = p * (1 + field.soft);
      for (let i = 0; i < field.f.length; i++) {
        const v = Math.min(1, Math.max(0, (t - field.f[i]) / field.soft));
        d[i * 4 + 3] = (inverse ? 1 - v : v) * 255;
      }
      ctx.putImageData(img, 0, 0);
      return c.toDataURL();
    };
    const set: MaskSet = { inn: [], out: [], imgs: [] };
    for (let i = 0; i <= STEPS; i++) {
      const p = i / STEPS;
      set.inn.push(draw(p, false));
      set.out.push(draw(p, true));
      if (i % 4 === 3) await new Promise((r) => setTimeout(r));
    }
    await Promise.all(
      [...set.inn, ...set.out].map((src) => {
        const im = new Image();
        im.src = src;
        set.imgs.push(im);
        return im.decode().catch(() => undefined);
      }),
    );
    set.inn = set.inn.map((u) => `url("${u}")`);
    set.out = set.out.map((u) => `url("${u}")`);
    ready.set(key, set);
    return set;
  })();
  pending.set(key, job);
  return job;
}

/** The mask images for progress p (0–1, already eased). */
export function maskFrame(set: MaskSet, p: number) {
  const i = Math.round(Math.min(1, Math.max(0, p)) * STEPS);
  return { inUrl: set.inn[i], outUrl: set.out[i] };
}
