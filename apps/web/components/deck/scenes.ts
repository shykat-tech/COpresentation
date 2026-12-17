import type { ScenePreset } from '@pm-deck/shared';

/** The background scenes PMs can pick, in picker order. */
export const SCENES: { value: Exclude<ScenePreset, 'custom'>; label: string; desc: string }[] = [
  { value: 'aurora', label: 'Aurora', desc: 'Soft ribbons of light' },
  { value: 'silk', label: 'Silk', desc: 'Folded satin' },
  { value: 'mesh', label: 'Mesh', desc: 'Drifting color fields' },
  { value: 'drift', label: 'Drift', desc: 'Hills in a long-exposure blur' },
  { value: 'halo', label: 'Halo', desc: 'A glowing ring in motion' },
];

export interface SceneColors {
  colorA: string;
  colorB: string;
  background: string;
}

/**
 * A CSS picture of a scene, without WebGL: used for slide thumbnails, the picker tiles
 * and as the fallback when WebGL isn't available.
 */
export function stillBackground(preset: ScenePreset, { colorA: a, colorB: b, background: bg }: SceneColors): string {
  switch (preset) {
    case 'silk':
      return `linear-gradient(115deg, transparent 20%, ${a}88 35%, transparent 48%, ${b}66 62%, transparent 76%), linear-gradient(160deg, ${a}44, transparent 60%), ${bg}`;
    case 'mesh':
      return `radial-gradient(60% 70% at 20% 25%, ${a}cc, transparent 70%), radial-gradient(55% 60% at 80% 75%, ${b}aa, transparent 70%), radial-gradient(40% 40% at 55% 15%, ${a}77, transparent 70%), ${bg}`;
    case 'drift':
      return `linear-gradient(168deg, ${b}cc 0%, ${b}66 22%, transparent 34%), linear-gradient(170deg, transparent 38%, ${a}cc 46%, ${a}99 58%, transparent 74%), linear-gradient(172deg, transparent 58%, ${a}aa 66%, ${bg} 100%), ${bg}`;
    case 'halo':
      return `radial-gradient(34% 12% at 58% 50%, transparent 86%, ${b} 92%, transparent 98%), linear-gradient(126deg, transparent 30%, ${a}55 45%, transparent 60%), ${bg}`;
    case 'custom':
      // The PM's own HTML scene can't be pictured without running it: a soft two-tone field.
      return `radial-gradient(70% 90% at 15% 20%, ${a}aa, transparent 65%), radial-gradient(60% 80% at 85% 80%, ${b}88, transparent 65%), conic-gradient(from 210deg at 60% 45%, ${bg}, ${a}33, ${bg}, ${b}33, ${bg})`;
    case 'aurora':
    default:
      return `radial-gradient(120% 80% at 20% 10%, ${a}66, transparent 60%), radial-gradient(90% 70% at 90% 90%, ${b}55, transparent 60%), ${bg}`;
  }
}

/** CSS transform for a scene drawn as an element (still picture, custom HTML), moved and sized like the shaders. */
export function placed(p: { x?: number; y?: number; zoom?: number }) {
  const x = p.x ?? 0;
  const y = p.y ?? 0;
  const z = p.zoom ?? 1;
  return x || y || z !== 1 ? `translate(${x * 100}%, ${y * 100}%) scale(${z})` : undefined;
}
