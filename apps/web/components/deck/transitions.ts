import type { TransitionKind } from '@pm-deck/shared';

/** Slide transitions PMs can pick, in picker order. */
export const TRANSITIONS: { value: TransitionKind; label: string; desc: string }[] = [
  { value: 'cut', label: 'Cut', desc: 'No animation' },
  { value: 'fade', label: 'Fade', desc: 'Soft cross-fade' },
  { value: 'push', label: 'Push', desc: 'Slides side by side' },
  { value: 'zoom', label: 'Zoom', desc: 'Zoom and blur through' },
];

export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
