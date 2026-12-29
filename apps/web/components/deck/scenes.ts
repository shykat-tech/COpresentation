import { luminance, type SceneName, type ScenePreset } from '@pm-deck/shared';

/** The background scenes PMs can pick, in picker order. */
export const SCENES: { value: SceneName; label: string; desc: string }[] = [
  { value: 'aurora', label: 'Aurora', desc: 'Soft ribbons of light' },
  { value: 'silk', label: 'Silk', desc: 'Folded satin' },
  { value: 'mesh', label: 'Mesh', desc: 'Drifting color fields' },
  { value: 'drift', label: 'Drift', desc: 'Hills in a long-exposure blur' },
  { value: 'halo', label: 'Halo', desc: 'A glowing ring in motion' },
  { value: 'horizon', label: 'Horizon', desc: 'The edge of a planet at sunrise' },
  { value: 'reeded', label: 'Ribbed glass', desc: 'Light moving behind fluted glass' },
  { value: 'threads', label: 'Threads', desc: 'Fine lines that gather and fan out' },
  { value: 'tide', label: 'Tide', desc: 'Open sea under a low moon' },
  { value: 'blocks', label: 'Blocks', desc: 'Columns rising and falling, like a city from above' },
  { value: 'pulse', label: 'Pulse', desc: 'A field of points with ripples of light' },
];

/** An SVG picture as a CSS layer: it scales with the slide, so thumbnails and tiles show the same thing. */
const picture = (body: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90" preserveAspectRatio="none">${body}</svg>`)}") 0 0 / 100% 100%`;
/** The ribs of fluted glass: a dark and a bright side each. */
const ribs = (dark: string, light: string) =>
  `repeating-linear-gradient(90deg, ${light}55 0, transparent 1.1%, transparent 2.6%, ${dark}aa 4.33%)`;
/** Square columns from above, lit at the right. */
const columns = (top: string, left: string, right: string) => {
  const one: string[] = [];
  for (let r = -1; r < 9; r++)
    for (let i = -1; i < 9; i++) {
      const x = i * 20 + (r % 2 ? 10 : 0);
      const h = 3 + ((i * 7 + r * 5 + 70) % 9);
      const y = r * 10 + 8 - h;
      const o = Math.max(0.12, 1 - Math.hypot((x - 112) / 85, (y - 42) / 60)).toFixed(2);
      one.push(`<g opacity="${o}"><path fill="${left}" d="M${x - 10} ${y}l10 5v22l-10-5z"/><path fill="${right}" d="M${x + 10} ${y}l-10 5v22l10-5z"/><path fill="${top}" d="M${x} ${y - 5}l10 5-10 5-10-5z"/></g>`);
    }
  return picture(one.join(''));
};
/** A sheaf of lines fanning out to the right. */
const strands = (color: string) => {
  const lines = Array.from({ length: 13 }, (_, i) => {
    const k = i / 12;
    return `<path d="M-2 ${54 + k * 5}C50 ${52 + k * 8} 80 ${24 + k * 58} 162 ${12 + k * 62}" stroke-opacity="${i % 3 === 0 ? 0.95 : 0.45}"/>`;
  });
  return picture(`<g fill="none" stroke="${color}" stroke-width=".7">${lines.join('')}</g>`);
};
/** Rows of points running to the horizon (each row = one dashed line of round caps), quieter at the left. */
const dots = (color: string) => {
  const rows = Array.from({ length: 9 }, (_, i) => {
    const k = (i + 1) / 9;
    const gap = 3 + k * 9;
    return `<path d="M${80 - gap * 30} ${32 + k * k * 54}H170" stroke-width="${0.6 + k * 1.7}" stroke-dasharray="0 ${gap}"/>`;
  });
  return picture(
    `<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="20" x2="110" y1="0" y2="0"><stop stop-color="${color}" stop-opacity=".2"/><stop offset="1" stop-color="${color}"/></linearGradient><g stroke="url(#g)" stroke-linecap="round">${rows.join('')}</g>`,
  );
};

export interface SceneColors {
  colorA: string;
  colorB: string;
  background: string;
}

/**
 * A CSS picture of a scene, without WebGL: used for slide thumbnails, the picker tiles
 * and as the fallback when WebGL isn't available.
 */
export function stillBackground(preset: ScenePreset, colors: SceneColors): string {
  const { colorA: a, colorB: b, background: bg } = colors;
  // Light pages get their own pictures, like the shaders' daylight look: white sheen, deep color.
  if (preset !== 'custom' && /^#[0-9a-f]{6}$/i.test(bg) && luminance(bg) >= 0.36) return lightStill(preset, colors);
  switch (preset) {
    case 'silk':
      return `linear-gradient(115deg, transparent 20%, ${a}88 35%, transparent 48%, ${b}66 62%, transparent 76%), linear-gradient(160deg, ${a}44, transparent 60%), ${bg}`;
    case 'mesh':
      return `radial-gradient(60% 70% at 20% 25%, ${a}cc, transparent 70%), radial-gradient(55% 60% at 80% 75%, ${b}aa, transparent 70%), radial-gradient(40% 40% at 55% 15%, ${a}77, transparent 70%), ${bg}`;
    case 'drift':
      return `linear-gradient(168deg, ${b}cc 0%, ${b}66 22%, transparent 34%), linear-gradient(170deg, transparent 38%, ${a}cc 46%, ${a}99 58%, transparent 74%), linear-gradient(172deg, transparent 58%, ${a}aa 66%, ${bg} 100%), ${bg}`;
    case 'halo':
      return `radial-gradient(34% 12% at 58% 50%, transparent 86%, ${b} 92%, transparent 98%), linear-gradient(126deg, transparent 30%, ${a}55 45%, transparent 60%), ${bg}`;
    case 'horizon':
      return `radial-gradient(90% 130% at 60% 158%, ${bg} 69.5%, #ffffffdd 70.3%, ${b}cc 71.5%, ${a}99 77%, transparent 100%), ${bg}`;
    case 'reeded':
      return `${ribs(bg, '#ffffff')}, radial-gradient(26% 46% at 72% 42%, ${b}, transparent 75%), linear-gradient(118deg, transparent 36%, ${a}cc 62%, transparent 88%), ${bg}`;
    case 'threads':
      return `${strands(b)}, radial-gradient(70% 55% at 75% 60%, ${a}77, transparent 75%), ${bg}`;
    case 'tide':
      return `radial-gradient(7% 60% at 70% 72%, ${b}cc, transparent 80%), radial-gradient(34% 34% at 70% 38%, ${b}aa, transparent 75%), linear-gradient(180deg, transparent 10%, ${a}aa 39.5%, ${b}99 40.5%, ${a}88 43%, ${bg} 100%), ${bg}`;
    case 'blocks':
      return `${columns(b, a, bg)}, ${bg}`;
    case 'pulse':
      return `${dots(b)}, radial-gradient(60% 40% at 62% 60%, ${a}cc, transparent 75%), ${bg}`;
    case 'custom':
      // The PM's own HTML scene can't be pictured without running it: a soft two-tone field.
      return `radial-gradient(70% 90% at 15% 20%, ${a}aa, transparent 65%), radial-gradient(60% 80% at 85% 80%, ${b}88, transparent 65%), conic-gradient(from 210deg at 60% 45%, ${bg}, ${a}33, ${bg}, ${b}33, ${bg})`;
    case 'aurora':
    default:
      return `radial-gradient(120% 80% at 20% 10%, ${a}66, transparent 60%), radial-gradient(90% 70% at 90% 90%, ${b}55, transparent 60%), ${bg}`;
  }
}

function lightStill(preset: ScenePreset, { colorA: a, colorB: b, background: bg }: SceneColors): string {
  switch (preset) {
    case 'silk':
      return `linear-gradient(118deg, transparent 18%, #ffffffd9 30%, transparent 40%, transparent 56%, #ffffffb3 64%, transparent 72%), linear-gradient(118deg, ${a}55 0%, ${b}77 24%, ${a}99 36%, ${b}99 50%, ${a}77 62%, ${b}55 78%, ${a}33 100%), ${bg}`;
    case 'mesh':
      return `radial-gradient(28% 34% at 36% 40%, #ffffffe6, transparent 70%), radial-gradient(60% 70% at 20% 25%, ${a}, transparent 70%), radial-gradient(42% 50% at 82% 72%, ${b}cc, transparent 70%), radial-gradient(60% 65% at 78% 76%, ${a}cc, transparent 72%), radial-gradient(40% 40% at 55% 15%, ${a}99, transparent 70%), ${bg}`;
    case 'drift':
      return `linear-gradient(170deg, transparent 30%, #ffffffb3 38%, transparent 44%), linear-gradient(168deg, ${b}55 0%, transparent 30%), linear-gradient(170deg, transparent 38%, ${a} 46%, ${b}cc 58%, ${a}cc 70%, ${b}99 100%), ${bg}`;
    case 'halo':
      return `radial-gradient(34% 12% at 58% 50%, transparent 82%, ${b} 90%, ${a}aa 94%, transparent 99%), radial-gradient(46% 22% at 58% 50%, transparent 55%, ${a}88 80%, transparent 100%), linear-gradient(126deg, transparent 30%, ${a}66 45%, transparent 60%), ${bg}`;
    case 'horizon':
      return `radial-gradient(90% 130% at 60% 158%, #ffffff 40%, ${a}99 69.5%, ${b} 70.3%, ${a} 72%, ${a}88 78%, transparent 100%), ${bg}`;
    case 'reeded':
      return `${ribs(b, '#ffffff')}, radial-gradient(26% 46% at 72% 42%, #ffffff, ${b}99 60%, transparent 85%), linear-gradient(118deg, transparent 36%, ${a} 62%, transparent 88%), ${bg}`;
    case 'threads':
      return `${strands(b)}, radial-gradient(70% 55% at 75% 60%, ${a}aa, transparent 75%), ${bg}`;
    case 'tide':
      return `radial-gradient(7% 60% at 70% 72%, #ffffff, transparent 80%), radial-gradient(34% 34% at 70% 38%, #ffffffcc, transparent 75%), linear-gradient(180deg, transparent 10%, ${a} 39.5%, ${b}cc 40.5%, ${a} 46%, ${a}aa 100%), ${bg}`;
    case 'blocks':
      return `${columns('#ffffff', a, b)}, ${bg}`;
    case 'pulse':
      return `${dots(b)}, radial-gradient(60% 40% at 62% 60%, ${a}, transparent 75%), ${bg}`;
    case 'aurora':
    default:
      return `radial-gradient(40% 30% at 35% 30%, #ffffffcc, transparent 70%), radial-gradient(120% 80% at 20% 10%, ${a}, transparent 60%), radial-gradient(90% 70% at 90% 90%, ${b}aa, transparent 60%), radial-gradient(50% 40% at 70% 40%, ${a}99, transparent 70%), ${bg}`;
  }
}

/** CSS transform for a scene drawn as an element (still picture, custom HTML), moved and sized like the shaders. */
export function placed(p: { x?: number; y?: number; zoom?: number }) {
  const x = p.x ?? 0;
  const y = p.y ?? 0;
  const z = p.zoom ?? 1;
  return x || y || z !== 1 ? `translate(${x * 100}%, ${y * 100}%) scale(${z})` : undefined;
}
