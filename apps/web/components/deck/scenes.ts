import type { ScenePreset } from '@pm-deck/shared';

/** The background scenes PMs can pick, in picker order. */
export const SCENES: { value: ScenePreset; label: string; desc: string }[] = [
  { value: 'aurora', label: 'Aurora', desc: 'Soft ribbons of light' },
  { value: 'silk', label: 'Silk', desc: 'Folded satin' },
  { value: 'mesh', label: 'Mesh', desc: 'Drifting color fields' },
  { value: 'contours', label: 'Contours', desc: 'Moving map lines' },
  { value: 'halftone', label: 'Halftone wave', desc: 'Dots that swell in waves' },
  { value: 'beams', label: 'Light beams', desc: 'Rays through haze' },
  { value: 'chrome', label: 'Liquid chrome', desc: 'Merging metal blobs' },
  { value: 'particles', label: 'Particles', desc: 'Flow or form the logo' },
  { value: 'glass', label: 'Fluted glass', desc: 'Color behind ribbed glass' },
  { value: 'terrain', label: 'Terrain', desc: 'Wireframe fly-over' },
  { value: 'fluid', label: 'Fluid ink', desc: 'Ink that follows the cursor' },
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
    case 'contours':
      return `repeating-radial-gradient(ellipse 120% 90% at 70% 60%, transparent 0 9px, ${a}99 9px 10px), radial-gradient(70% 70% at 70% 60%, ${b}33, transparent 70%), ${bg}`;
    case 'halftone':
      return `radial-gradient(circle at 50% 50%, ${b} 0 2px, transparent 2.6px) 0 0 / 10px 10px, radial-gradient(70% 70% at 60% 40%, ${a}55, transparent 70%), ${bg}`;
    case 'beams':
      return `conic-gradient(from 160deg at 22% -20%, transparent 0deg, ${a}88 8deg, transparent 16deg, ${b}66 26deg, transparent 34deg, ${a}55 44deg, transparent 52deg), ${bg}`;
    case 'glass':
      return `repeating-linear-gradient(90deg, #ffffff10 0 2px, transparent 2px 9px, #00000018 9px 11px), radial-gradient(45% 60% at 30% 40%, ${a}, transparent 70%), radial-gradient(40% 50% at 72% 62%, ${b}cc, transparent 70%), ${bg}`;
    case 'terrain':
      return `linear-gradient(${bg} 0 38%, transparent 70%), repeating-linear-gradient(90deg, ${a}88 0 1px, transparent 1px 14px), repeating-linear-gradient(0deg, ${b}77 0 1px, transparent 1px 12px), ${bg}`;
    case 'chrome':
      return `radial-gradient(22% 30% at 62% 42%, #ffffffcc, transparent 60%), radial-gradient(30% 40% at 66% 50%, ${b}, ${a} 55%, transparent 72%), radial-gradient(18% 24% at 82% 68%, ${b}, ${a} 60%, transparent 74%), ${bg}`;
    case 'particles':
      return `radial-gradient(circle at 50% 50%, ${b} 0 1px, transparent 1.6px) 0 0 / 9px 9px, radial-gradient(60% 60% at 65% 50%, ${a}66, transparent 70%), ${bg}`;
    case 'fluid':
      return `radial-gradient(35% 45% at 30% 60%, ${a}cc, transparent 70%), radial-gradient(30% 40% at 62% 38%, ${b}aa, transparent 70%), radial-gradient(25% 30% at 78% 70%, ${a}88, transparent 70%), ${bg}`;
    case 'aurora':
    default:
      return `radial-gradient(120% 80% at 20% 10%, ${a}66, transparent 60%), radial-gradient(90% 70% at 90% 90%, ${b}55, transparent 60%), ${bg}`;
  }
}
