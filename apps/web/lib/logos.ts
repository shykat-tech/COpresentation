'use client';

import { useEffect, useState } from 'react';
import type { LogoItem } from '@pm-deck/shared';
import { api } from './api';
import { useKept } from './deleteLater';

/** The logo library, loaded once per page and shared by every picker (refreshed after a change). */
let cache: Promise<LogoItem[]> | null = null;
const listeners = new Set<(l: LogoItem[]) => void>();

export function loadLogos(fresh = false): Promise<LogoItem[]> {
  if (fresh || !cache) {
    cache = api.listLogos();
    cache.then((l) => listeners.forEach((f) => f(l))).catch(() => (cache = null));
  }
  return cache;
}

/** [logos (null while loading), error]. */
export function useLogos(enabled = true): [LogoItem[] | null, string | null] {
  const [logos, setLogos] = useState<LogoItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    listeners.add(setLogos);
    loadLogos().then(setLogos, (e) => setError((e as Error).message));
    return () => void listeners.delete(setLogos);
  }, [enabled]);
  return [useKept('logo', logos), error];
}

/**
 * A version of a logo for dark pages: every visible pixel turned white, transparency kept (PNG data URL).
 * Works for pictures with a see-through background; a logo on a solid box would become a white box.
 */
export async function whiteVersion(src: string, ink = '#ffffff'): Promise<string> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  const w = img.naturalWidth || 800;
  const h = img.naturalHeight || 400;
  const k = Math.min(1, 1600 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  const g = canvas.getContext('2d')!;
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = ink;
  g.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

/** Whether a picture has see-through pixels at its corners (a white version only makes sense then). */
export async function hasClearBackground(src: string): Promise<boolean> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0, 64, 64);
    const d = g.getImageData(0, 0, 64, 64).data;
    const a = (x: number, y: number) => d[(y * 64 + x) * 4 + 3];
    return [a(0, 0), a(63, 0), a(0, 63), a(63, 63)].filter((v) => v < 30).length >= 3;
  } catch {
    return true;
  }
}

/**
 * A logo picture with its empty border cut off (see-through pixels, or a plain background the color of its corners),
 * plus a little room around it, so it sits centered wherever it's shown. PNG data URL; null when there is nothing
 * to cut (or the picture can't be read).
 */
export async function trimLogo(dataUrl: string): Promise<string | null> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, w, h).data;
  const at = (x: number, y: number) => (y * w + x) * 4;
  const corner = at(0, 0);
  const clear = d[corner + 3] < 16;
  const [r0, g0, b0] = [d[corner], d[corner + 1], d[corner + 2]];
  // Background = see-through, or (an opaque picture) close to the corner color.
  const empty = (i: number) =>
    clear ? d[i + 3] < 16 : Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0) < 36;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (!empty(at(x, y))) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04);
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad);
  y1 = Math.min(h - 1, y1 + pad);
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;
  if (cw >= w - 2 && ch >= h - 2) return null;
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  out.getContext('2d')!.drawImage(c, x0, y0, cw, ch, 0, 0, cw, ch);
  return out.toDataURL('image/png');
}

/** A client name guessed from a logo's file name ("bata_png_seeklogo-16999 (1).png" → "Bata"). */
export function nameFromFile(file: string): string {
  const s = file
    .replace(/\.[^.]+$/, '')
    .replace(/\(\d+\)/g, ' ')
    .replace(/[-_.]+/g, ' ')
    .replace(/\b(logo|logos|logotype|seeklogo|brandslogo|png|svg|jpe?g|webp|vector|transparent|white|black|dark|light|colou?r|icon|hd|\d+)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

/**
 * Whether a logo's ink is light (made for dark pages) or dark: the mean brightness of its visible pixels. Only for
 * pictures with a see-through background (null otherwise, or when the picture can't be read, e.g. no CORS).
 */
export async function inkTone(src: string): Promise<'light' | 'dark' | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = Math.max(8, Math.round((96 * (img.naturalHeight || 48)) / (img.naturalWidth || 96)));
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let sum = 0;
    let n = 0;
    let clear = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 30) {
        clear++;
        continue;
      }
      if (d[i + 3] < 128) continue;
      sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      n++;
    }
    if (!n || clear < d.length / 4 / 10) return null;
    return sum / n > 0.72 ? 'light' : 'dark';
  } catch {
    return null;
  }
}

const inkCache = new Map<string, Promise<'light' | 'dark' | null>>();
/** inkTone, cached per picture, as a hook (null until known). */
export function useInkTone(src: string | undefined): 'light' | 'dark' | null {
  const [tone, setTone] = useState<'light' | 'dark' | null>(null);
  useEffect(() => {
    if (!src) return setTone(null);
    let live = true;
    if (!inkCache.has(src)) inkCache.set(src, inkTone(src));
    void inkCache.get(src)!.then((t) => live && setTone(t));
    return () => {
      live = false;
    };
  }, [src]);
  return tone;
}
