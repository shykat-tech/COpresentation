import type { CSSProperties } from 'react';
import type { BackdropProps } from './ImmersiveBackdrop';
import {
  customSceneOf,
  DEFAULT_SCENE,
  fontById,
  resolveLayer,
  luminance,
  readableAccent,
  skinById,
  shade,
  textOn,
  type Deck,
  type SceneSettings,
  type Slide,
} from '@pm-deck/shared';

const DARK = { bg: '#0a0a0b', fg: '#f2f2f3', card: '#141417', accent: '#d4d4d8' };
const LIGHT = { bg: '#f6f5f2', fg: '#0d0d0f', card: '#ffffff', accent: '#26262b' };

export type Tone = 'dark' | 'light';

export interface SlideTheme {
  vars: CSSProperties;
  tone: Tone;
  accentBrand: boolean;
  /** The page's soft glow is in the brand color. */
  glowBrand: boolean;
  scene: SceneSettings & { colorA: string; colorB: string; background: string };
}

/** Mix two hex colors. */
function mix(a: string, b: string, t: number) {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return (
    '#' +
    x
      .map((v, i) =>
        Math.round(v + (y[i] - v) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

/** hex → [hue 0–360, saturation 0–1, lightness 0–1] */
function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
function fromHsl(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
}

/** Pearl: the neutral scene colors on light pages (cool silver, a deeper slate for depth). */
const PEARL = { colorA: '#d5dbe9', colorB: '#8790ab' };

/**
 * Scene colors from one color on a light page: a luminous tint and a deep, rich tone a little
 * along the color wheel, so the scene has light, depth and color (mixing toward white alone
 * turns colors chalky, gold into khaki). Near-gray colors fall back to pearl.
 */
function lightScene(c: string): { colorA: string; colorB: string } {
  const [h, s] = toHsl(c);
  if (s < 0.12) return PEARL;
  const sat = Math.min(0.92, Math.max(0.6, s));
  return {
    colorA: fromHsl(h, sat * 0.92, 0.76),
    colorB: fromHsl((h + 352) % 360, Math.min(0.95, sat * 1.05), 0.5),
  };
}

/**
 * Resolve the colors for one slide. Each slide picks its own surface (deck default,
 * dark, light, the client brand color or any custom color); text and card colors
 * are derived from the surface so contrast always holds.
 */
export function slideTheme(deck: Deck, slide: Slide): SlideTheme {
  const brand = deck.theme.brand.primary;
  const scene = { ...DEFAULT_SCENE, ...(typeof slide.scene === 'object' ? slide.scene : {}) };
  let surface = slide.surface ?? 'deck';
  let surfaceColor = slide.surfaceColor;

  // Case studies carry their own client color unless the slide forces a surface.
  const caseAccent = slide.block === 'caseStudy' ? (slide.content.accent as string | undefined) : undefined;
  if (caseAccent && surface === 'deck') {
    surface = 'custom';
    surfaceColor = caseAccent;
  }
  if (surface === 'deck') surface = deck.theme.base;

  let bg: string;
  let fg: string;
  let card: string;
  let neutralAccent: string;
  const colored = surface === 'brand' || surface === 'custom';

  const skin = skinById(deck.theme.skin);
  if (surface === 'dark') {
    ({ bg, fg, card, accent: neutralAccent } = skin?.dark ?? DARK);
  } else if (surface === 'light') {
    ({ bg, fg, card, accent: neutralAccent } = skin?.light ?? LIGHT);
  } else {
    bg = surface === 'brand' ? brand : surfaceColor || brand;
    fg = textOn(bg);
    card = shade(bg, fg === '#ffffff' ? 0.07 : -0.05);
    neutralAccent = fg;
  }

  const tone: Tone = luminance(bg) < 0.36 ? 'dark' : 'light';
  const accentBrand = slide.accent === 'brand' && !colored;
  const accent = accentBrand ? readableAccent(brand, bg) : neutralAccent;

  // The soft glow over the page belongs to the background: it follows the scene's own color (brand or a gray), else the accent.
  const own = !colored && scene.color && /^#[0-9a-f]{6}$/i.test(scene.color) ? scene.color : null;
  const glowBrand = own?.toLowerCase() === brand.toLowerCase() ? true : own && toHsl(own)[1] < 0.12 ? false : accentBrand;

  // Scene colors: soft on light pages, glowing on dark pages, tonal on colored pages.
  let colorA: string;
  let colorB: string;
  if (colored && !scene.color) {
    colorA = shade(bg, tone === 'dark' ? 0.28 : -0.18);
    colorB = shade(bg, tone === 'dark' ? 0.55 : -0.35);
  } else if (scene.color && /^#[0-9a-f]{6}$/i.test(scene.color)) {
    // The PM's own scene color, toned to the page like a brand accent.
    const c = scene.color;
    if (tone === 'dark') {
      colorA = mix(c, bg, 0.15);
      colorB = shade(c, 0.45);
    } else ({ colorA, colorB } = lightScene(c));
  } else if (accentBrand) {
    if (tone === 'dark') {
      colorA = mix(brand, bg, 0.15);
      colorB = shade(brand, 0.45);
    } else ({ colorA, colorB } = lightScene(brand));
  } else if (tone === 'dark') {
    colorA = '#3a3a48';
    colorB = '#8e8ea3';
  } else ({ colorA, colorB } = PEARL);

  return {
    tone,
    accentBrand,
    glowBrand,
    vars: {
      ['--bg' as string]: bg,
      ['--fg' as string]: fg,
      ['--card' as string]: card,
      ['--accent' as string]: accent,
      ['--brand' as string]: brand,
      ['--grain' as string]: String(scene.grain * 0.2),
      ...fontVars(deck),
    },
    scene: { ...scene, colorA, colorB, background: bg },
  };
}

/** Props for the slide's live background, or null when the slide doesn't use the Immersive style. */
export function backdropProps(deck: Deck, slide: Slide, theme = slideTheme(deck, slide)): BackdropProps | null {
  if (resolveLayer(deck, slide) !== 'immersive') return null;
  const sc = theme.scene;
  // A custom scene that was removed from the deck shows as the default scene.
  const own = customSceneOf(deck, sc);
  return {
    preset: sc.preset === 'custom' && !own ? DEFAULT_SCENE.preset : sc.preset,
    ...(own ? { custom: own.id, html: own.html } : {}),
    noise: sc.noise,
    speed: sc.speed,
    intensity: sc.intensity,
    grain: sc.grain,
    mouse: sc.mouse,
    colorA: sc.colorA,
    colorB: sc.colorB,
    background: sc.background,
    x: sc.x ?? 0,
    y: sc.y ?? 0,
    zoom: sc.zoom ?? 1,
  };
}

/** Deck typography (theme.fonts) as the slide's --font-display / --font-ui. */
export function fontVars(deck: Deck): Record<string, string> {
  const out: Record<string, string> = {};
  const display = fontById(deck.theme.fonts?.display);
  const body = fontById(deck.theme.fonts?.body);
  if (display) out['--font-display'] = display.family;
  if (body) out['--font-ui'] = body.family;
  return out;
}
