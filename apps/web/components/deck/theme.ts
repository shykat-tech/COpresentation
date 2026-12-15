import type { CSSProperties } from 'react';
import type { BackdropProps } from './ImmersiveBackdrop';
import {
  DEFAULT_SCENE,
  resolveLayer,
  luminance,
  readableAccent,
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

  if (surface === 'dark') {
    ({ bg, fg, card, accent: neutralAccent } = DARK);
  } else if (surface === 'light') {
    ({ bg, fg, card, accent: neutralAccent } = LIGHT);
  } else {
    bg = surface === 'brand' ? brand : surfaceColor || brand;
    fg = textOn(bg);
    card = shade(bg, fg === '#ffffff' ? 0.07 : -0.05);
    neutralAccent = fg;
  }

  const tone: Tone = luminance(bg) < 0.36 ? 'dark' : 'light';
  const accentBrand = slide.accent === 'brand' && !colored;
  const accent = accentBrand ? readableAccent(brand, bg) : neutralAccent;

  // Scene colors: soft on light pages, glowing on dark pages, tonal on colored pages.
  let colorA: string;
  let colorB: string;
  if (colored) {
    colorA = shade(bg, tone === 'dark' ? 0.28 : -0.18);
    colorB = shade(bg, tone === 'dark' ? 0.55 : -0.35);
  } else if (accentBrand) {
    colorA = tone === 'dark' ? mix(brand, bg, 0.15) : mix(brand, '#ffffff', 0.45);
    colorB = tone === 'dark' ? shade(brand, 0.45) : mix(brand, bg, 0.25);
  } else {
    colorA = tone === 'dark' ? '#3a3a48' : '#dcdbe4';
    colorB = tone === 'dark' ? '#8e8ea3' : '#bdbccb';
  }

  return {
    tone,
    accentBrand,
    vars: {
      ['--bg' as string]: bg,
      ['--fg' as string]: fg,
      ['--card' as string]: card,
      ['--accent' as string]: accent,
      ['--brand' as string]: brand,
      ['--grain' as string]: String(scene.grain * 0.2),
    },
    scene: { ...scene, colorA, colorB, background: bg },
  };
}

/** Props for the slide's live background, or null when the slide doesn't use the Immersive style. */
export function backdropProps(deck: Deck, slide: Slide, theme = slideTheme(deck, slide)): BackdropProps | null {
  if (resolveLayer(deck, slide) !== 'immersive') return null;
  const sc = theme.scene;
  return {
    preset: sc.preset,
    noise: sc.noise,
    speed: sc.speed,
    intensity: sc.intensity,
    grain: sc.grain,
    mouse: sc.mouse,
    colorA: sc.colorA,
    colorB: sc.colorB,
    background: sc.background,
  };
}
