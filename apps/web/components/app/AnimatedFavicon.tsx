'use client';

import { useEffect } from 'react';
import { CO_PATH } from './CodesignMark';

const SIZE = 64;
const FPS = 20;
/** One loop: a light runs along the mark (round the C, up the stroke, round the O), then it rests. */
const RUN_MS = 2200;
const LOOP_MS = 4000;
/** The mark in the icon: 58px wide, centred (same as app/icon.svg). */
const SCALE = 58 / 73;
const OX = 3;
const OY = (SIZE - 36.5 * SCALE) / 2;

// The light's route in mark units: the C ring's middle line, the diagonal stroke, the O ring.
const R = 12.3;
const C = { x: 18.25, y: 18.25 };
const O = { x: 54.75, y: 18.25 };
const at = (c: { x: number; y: number }, a: number) => ({ x: c.x + Math.cos(a) * R, y: c.y + Math.sin(a) * R });
const C_FROM = -Math.PI / 4; // the C's top end, going up and round to its bottom end
const C_SWEEP = -1.5 * Math.PI;
const D_FROM = at(C, C_FROM + C_SWEEP);
const O_FROM = (5 * Math.PI) / 4; // where the stroke meets the O, then once round
const D_TO = at(O, O_FROM);
const LEN_C = Math.abs(C_SWEEP) * R;
const LEN_D = Math.hypot(D_TO.x - D_FROM.x, D_TO.y - D_FROM.y);
const LEN_O = 2 * Math.PI * R;
const LEN = LEN_C + LEN_D + LEN_O;

function route(u: number) {
  let s = u * LEN;
  if (s < LEN_C) return at(C, C_FROM + (s / LEN_C) * C_SWEEP);
  s -= LEN_C;
  if (s < LEN_D)
    return { x: D_FROM.x + ((D_TO.x - D_FROM.x) * s) / LEN_D, y: D_FROM.y + ((D_TO.y - D_FROM.y) * s) / LEN_D };
  s -= LEN_D;
  return at(O, O_FROM + (s / LEN_O) * 2 * Math.PI);
}

/**
 * Animated tab icon: the CO mark with a light running along it. Browsers don't animate SVG/GIF favicons
 * (Chrome shows the first frame), so frames are drawn on a small canvas and swapped into the icon links.
 * `app/icon.svg` is the still icon (first paint, reduced motion).
 */
export function AnimatedFavicon() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const g = canvas.getContext('2d');
    if (!g) return;
    const mark = new Path2D(CO_PATH);

    // Next adds a link for app/icon.svg (possibly after this runs, with its metadata); every frame goes to all
    // icon links so the browser can't prefer a still one. Each link's own href is restored on unmount.
    const originals = new Map<HTMLLinkElement, { href: string; type: string }>();
    const iconLinks = () => {
      const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]'));
      if (!links.length) {
        const link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
        links.push(link);
      }
      for (const l of links) {
        if (originals.has(l)) continue;
        originals.set(l, { href: l.href, type: l.type });
        l.type = 'image/png';
        l.removeAttribute('sizes');
      }
      return links;
    };

    let last = '';
    const draw = (t: number) => {
      const p = (t % LOOP_MS) / RUN_MS; // 0..1 while the light runs, > 1 at rest
      g.clearRect(0, 0, SIZE, SIZE);
      g.fillStyle = '#0a0a0b';
      g.beginPath();
      g.roundRect(0, 0, SIZE, SIZE, 14);
      g.fill();
      g.save();
      g.translate(OX, OY);
      g.scale(SCALE, SCALE);
      g.fillStyle = '#f2f2f5';
      g.fill(mark);
      if (p < 1) {
        // ease in and out, with a fading tail; clipped to the mark so it only lights the letters
        const u = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
        g.clip(mark);
        for (let k = 7; k >= 0; k--) {
          const q = route(Math.max(0, u - k * 0.018));
          const glow = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, 9);
          const alpha = k === 0 ? 1 : 0.55 * (1 - k / 8);
          glow.addColorStop(0, `rgba(245, 198, 107, ${alpha})`);
          glow.addColorStop(1, 'rgba(245, 198, 107, 0)');
          g.fillStyle = glow;
          g.fillRect(q.x - 9, q.y - 9, 18, 18);
        }
      }
      g.restore();
      const url = canvas.toDataURL('image/png');
      if (url === last) return; // at rest: nothing to swap
      last = url;
      for (const l of iconLinks()) l.href = url;
    };

    const start = performance.now();
    const timer = window.setInterval(() => draw(performance.now() - start), 1000 / FPS);
    draw(0);
    return () => {
      window.clearInterval(timer);
      originals.forEach((o, l) => {
        l.href = o.href;
        l.type = o.type;
      });
    };
  }, []);
  return null;
}
