import type { ReactElement } from 'react';
import type { LineArtName } from '@pm-deck/shared';

/**
 * Starter line-art library. Every stroke uses pathLength=1 so CSS can "draw" it
 * (see .lineart rules in globals.css). Designers can replace or extend these;
 * the AI only picks names from LINEART_NAMES.
 */
type D = (string | { d: string; c?: string })[];

const L = (d: string) => d;

const ART: Record<LineArtName, D> = {
  speed: [
    L('M30 140 A75 75 0 1 1 170 140'),
    L('M44 132 A62 62 0 1 1 156 132'),
    L('M100 130 L148 78'),
    L('M92 130 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0'),
    L('M40 100 h10 M100 40 v10 M160 100 h-10 M57 57 l7 7 M143 57 l-7 7'),
    L('M20 170 h60 M120 170 h60'),
    { d: 'M150 60 l14 -14 M158 70 l18 -10 M140 52 l8 -18', c: 'accent' },
  ],
  mobile: [
    L('M70 30 h60 a10 10 0 0 1 10 10 v120 a10 10 0 0 1 -10 10 h-60 a10 10 0 0 1 -10 -10 v-120 a10 10 0 0 1 10 -10 z'),
    L('M90 40 h20'),
    L('M72 56 h56 v40 h-56 z'),
    L('M72 106 h40 M72 116 h56 M72 126 h30'),
    L('M92 156 h16'),
    { d: 'M150 60 a22 22 0 0 1 0 30 M160 50 a36 36 0 0 1 0 50 M170 40 a50 50 0 0 1 0 70', c: 'accent' },
    L('M30 150 h22 M24 160 h28'),
  ],
  security: [
    L('M100 28 L156 48 V96 C156 130 132 156 100 170 C68 156 44 130 44 96 V48 Z'),
    L('M100 44 L142 59 V96 C142 122 124 142 100 154 C76 142 58 122 58 96 V59 Z'),
    { d: 'M78 98 L94 114 L124 82', c: 'accent' },
    L('M20 100 a80 30 0 1 0 160 0 a80 30 0 1 0 -160 0'),
  ],
  cms: [
    L('M24 40 h152 a6 6 0 0 1 6 6 v108 a6 6 0 0 1 -6 6 h-152 a6 6 0 0 1 -6 -6 v-108 a6 6 0 0 1 6 -6 z'),
    L('M18 58 h164'),
    L('M28 49 h4 M38 49 h4 M48 49 h4'),
    L('M32 70 h60 v36 h-60 z'),
    L('M102 70 h66 v16 h-66 z M102 92 h66 v14 h-66 z'),
    L('M32 116 h136 M32 128 h100 M32 140 h120'),
    { d: 'M140 120 l22 40 l6 -16 l16 -4 z', c: 'accent' },
  ],
  growth: [
    L('M30 30 V170 H180'),
    L('M30 140 h150 M30 110 h150 M30 80 h150 M30 50 h150'),
    { d: 'M40 150 L76 118 L104 128 L134 86 L170 52', c: 'accent' },
    L('M158 50 h14 v14'),
    L('M72 118 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M100 128 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M130 86 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0'),
  ],
  commerce: [
    L('M50 70 h100 l-8 96 h-84 z'),
    L('M76 70 v-12 a24 24 0 0 1 48 0 v12'),
    L('M76 86 a3 3 0 1 0 0.1 0 M124 86 a3 3 0 1 0 0.1 0'),
    { d: 'M128 118 l24 -24 h26 v26 l-24 24 z M168 104 a3 3 0 1 0 0.1 0', c: 'accent' },
    L('M60 150 h70'),
  ],
  globe: [
    L('M100 30 a70 70 0 1 0 0.1 0'),
    L('M100 30 C70 60 70 140 100 170 C130 140 130 60 100 30'),
    L('M30 100 h140 M40 64 h120 M40 136 h120'),
    { d: 'M18 120 C40 170 170 150 182 80', c: 'accent' },
    L('M178 70 a6 6 0 1 0 0.1 0'),
  ],
  layers: [
    L('M100 40 L170 76 L100 112 L30 76 Z'),
    L('M30 100 L100 136 L170 100'),
    L('M30 124 L100 160 L170 124'),
    { d: 'M100 58 L134 76 L100 94 L66 76 Z', c: 'accent' },
  ],
};

export function LineArt({ name }: { name: LineArtName }): ReactElement {
  const parts = ART[name] ?? ART.globe;
  return (
    <svg className="lineart" viewBox="0 0 200 200" fill="none" aria-hidden>
      <circle className="lineart-orbit" cx="100" cy="100" r="92" pathLength={1} />
      {parts.map((part, i) => {
        const d = typeof part === 'string' ? part : part.d;
        const accent = typeof part !== 'string' && part.c === 'accent';
        return (
          <path
            key={i}
            d={d}
            pathLength={1}
            className={accent ? 'la-accent' : undefined}
            style={{ ['--i' as string]: i }}
          />
        );
      })}
    </svg>
  );
}
