import type { CSSProperties, ReactElement } from 'react';
import { ART_VIEWBOX, cleanPathData, type CustomArt, type LineArtName } from '@pm-deck/shared';

/**
 * The line-art library: layered product-illustration drawings in a 200 × 200 box. Each part has a tone:
 * line (text color), soft (quiet secondary line), accent (accent color), dash (dashed connector), glass (a faint
 * panel fill for depth), tint (a soft wash of the accent color) or dot (a small glowing accent dot). Lines draw
 * themselves in on premium slides; fills and dots fade in. The AI only picks names from LINEART_NAMES.
 */
type Tone = 'line' | 'soft' | 'accent' | 'dash' | 'glass' | 'tint' | 'dot';
type Part = { d: string; t: Tone };
type D = Part[];

const n2 = (v: number) => Math.round(v * 100) / 100;
/** Rounded rectangle. */
const R = (x: number, y: number, w: number, h: number, r = 8) =>
  `M${x + r} ${y} h${w - 2 * r} a${r} ${r} 0 0 1 ${r} ${r} v${h - 2 * r} a${r} ${r} 0 0 1 ${-r} ${r} h${-(w - 2 * r)} a${r} ${r} 0 0 1 ${-r} ${-r} v${-(h - 2 * r)} a${r} ${r} 0 0 1 ${r} ${-r} z`;
/** Circle. */
const C = (cx: number, cy: number, r: number) => `M${n2(cx - r)} ${cy} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`;
/** Ellipse. */
const E = (cx: number, cy: number, rx: number, ry: number) =>
  `M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${2 * rx} 0 a${rx} ${ry} 0 1 0 ${-2 * rx} 0`;
/** Four-point sparkle. */
const SPARK = (x: number, y: number, r = 7) =>
  `M${x} ${y - r} q${n2(r * 0.22)} ${n2(r * 0.78)} ${r} ${r} q${n2(-r * 0.78)} ${n2(r * 0.22)} ${-r} ${r} q${n2(-r * 0.22)} ${n2(-r * 0.78)} ${-r} ${-r} q${n2(r * 0.78)} ${n2(-r * 0.22)} ${r} ${-r} z`;
/** A gear outline: n teeth between radii r1 (root) and r2 (tip). */
const GEAR = (cx: number, cy: number, r1: number, r2: number, n: number) => {
  const s = (Math.PI * 2) / n;
  const pt = (r: number, a: number) => `${n2(cx + r * Math.cos(a))} ${n2(cy + r * Math.sin(a))}`;
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = i * s - Math.PI / 2;
    d += `${i ? 'L' : 'M'}${pt(r1, a - s * 0.3)} L${pt(r2, a - s * 0.17)} L${pt(r2, a + s * 0.17)} L${pt(r1, a + s * 0.3)} `;
  }
  return `${d}Z`;
};

const line = (d: string): Part => ({ d, t: 'line' });
const soft = (d: string): Part => ({ d, t: 'soft' });
const acc = (d: string): Part => ({ d, t: 'accent' });
const dash = (d: string): Part => ({ d, t: 'dash' });
const tint = (d: string): Part => ({ d, t: 'tint' });
/** A glass panel: its fill and its outline. */
const panel = (d: string, outline: Tone = 'line'): Part[] => [{ d, t: 'glass' }, { d, t: outline }];
const dot = (x: number, y: number, r = 2.6): Part => ({ d: C(x, y, r), t: 'dot' });

const ART: Record<LineArtName, D> = {
  speed: [
    tint(R(70, 26, 110, 92, 26)),
    ...panel(R(22, 48, 136, 120, 20)),
    soft('M58 140 A44 44 0 1 1 122 140'),
    soft('M48 116 h6 M90 70 v6 M126 116 h6 M60 84 l4 4 M120 84 l-4 4'),
    line('M46 146 A54 54 0 1 1 134 146'),
    acc('M46 146 A54 54 0 0 1 120 70'),
    line('M90 124 L116 92'),
    line(C(90, 124, 6)),
    ...panel(R(122, 28, 62, 30, 9)),
    acc('M132 46 l8 -8 l6 6 l12 -10'),
    soft('M164 40 h10 M164 47 h6'),
    soft('M40 156 h24 M116 156 h24'),
    dash('M8 92 h18 M12 104 h12'),
    dot(120, 70, 3.4),
    dot(176, 76),
    dot(30, 34, 2),
  ],
  mobile: [
    tint(R(100, 40, 76, 116, 24)),
    ...panel(R(52, 22, 72, 156, 16)),
    soft('M78 32 h20'),
    ...panel(R(62, 44, 52, 40, 7), 'soft'),
    acc('M72 76 v-8 M82 76 v-16 M92 76 v-11 M102 76 v-22'),
    soft('M62 98 h52 M62 110 h38 M62 122 h46'),
    tint(R(62, 140, 52, 16, 8)),
    acc(R(62, 140, 52, 16, 8)),
    ...panel(R(108, 56, 74, 30, 10)),
    soft('M134 66 h36 M134 75 h22'),
    dot(121, 71, 4.4),
    soft('M146 122 a20 20 0 0 1 0 28 M156 114 a32 32 0 0 1 0 44'),
    dash('M28 70 h14 M22 84 h20'),
    dot(170, 34, 2),
    dot(34, 150, 2),
  ],
  security: [
    tint(R(76, 30, 104, 96, 30)),
    tint(E(100, 172, 52, 7)),
    ...panel('M100 22 L152 40 V88 C152 122 130 148 100 162 C70 148 48 122 48 88 V40 Z'),
    soft('M100 38 L138 52 V88 C138 114 122 134 100 146 C78 134 62 114 62 88 V52 Z'),
    tint(R(84, 86, 32, 28, 7)),
    acc(R(84, 86, 32, 28, 7)),
    acc('M90 86 v-8 a10 10 0 0 1 20 0 v8'),
    line('M100 96 v8'),
    ...panel(R(132, 112, 54, 28, 9)),
    acc('M141 126 l5 5 l10 -10'),
    soft('M162 122 h16 M162 130 h10'),
    dash('M14 72 h22 M10 88 h28 M16 104 h20'),
    dot(152, 40),
    dot(36, 140, 2),
  ],
  cms: [
    tint(R(56, 22, 128, 96, 18)),
    ...panel(R(14, 42, 156, 116, 12)),
    line('M14 62 h156'),
    soft(`${C(26, 52, 2.4)} ${C(35, 52, 2.4)} ${C(44, 52, 2.4)}`),
    soft(R(62, 48, 80, 9, 4.5)),
    ...panel(R(26, 74, 64, 46, 6), 'soft'),
    soft('M30 114 l16 -16 l10 10 l14 -14 l16 16'),
    acc(C(74, 88, 4)),
    soft('M100 80 h56 M100 90 h44 M100 100 h50'),
    tint(R(100, 108, 36, 12, 6)),
    acc(R(100, 108, 36, 12, 6)),
    soft(`${R(26, 130, 40, 18, 4)} ${R(72, 130, 40, 18, 4)} ${R(118, 130, 40, 18, 4)}`),
    tint('M146 122 l16 32 l5 -13 l13 -4 z'),
    acc('M146 122 l16 32 l5 -13 l13 -4 z'),
    dot(184, 36, 2),
    dot(20, 170, 2),
  ],
  growth: [
    ...panel(R(18, 28, 164, 144, 18)),
    soft('M36 72 h128 M36 102 h128 M36 132 h128'),
    soft('M48 152 v-10 M80 152 v-16 M108 152 v-24 M136 152 v-32'),
    tint('M36 152 L66 124 L94 132 L124 92 L164 58 V152 Z'),
    acc('M36 152 L66 124 L94 132 L124 92 L164 58'),
    dot(66, 124, 3),
    dot(94, 132, 3),
    dot(124, 92, 3),
    dot(164, 58, 4.2),
    ...panel(R(110, 10, 76, 30, 9)),
    acc('M122 30 l6 -6 l6 6 M128 24 v12'),
    soft('M142 20 h32 M142 29 h20'),
    dash('M164 62 v86'),
  ],
  commerce: [
    tint(R(92, 34, 88, 84, 24)),
    ...panel('M34 70 h96 l-8 94 h-80 z'),
    line('M60 70 v-12 a22 22 0 0 1 44 0 v12'),
    soft(`${C(60, 86, 2)} ${C(104, 86, 2)}`),
    soft('M50 148 h60'),
    ...panel(R(112, 86, 72, 82, 11)),
    soft(R(121, 95, 54, 34, 6)),
    soft('M125 125 l12 -12 l8 8 l10 -10 l16 16'),
    soft('M121 140 h34 M121 150 h22'),
    tint(R(150, 146, 26, 12, 6)),
    acc(R(150, 146, 26, 12, 6)),
    tint('M16 116 l18 -18 h22 v22 l-18 18 z'),
    acc('M16 116 l18 -18 h22 v22 l-18 18 z'),
    acc(C(48, 106, 3)),
    dot(176, 28),
    dot(26, 52, 2),
  ],
  globe: [
    tint(C(118, 84, 52)),
    ...panel(C(94, 106, 58)),
    soft('M94 48 C62 76 62 136 94 164 C126 136 126 76 94 48'),
    soft('M36 106 h116 M44 76 h100 M44 136 h100'),
    acc('M20 138 C40 182 172 156 180 84'),
    dash('M180 84 C184 62 164 50 140 56'),
    dash('M72 84 Q96 70 118 122'),
    dot(72, 84, 3.4),
    dot(118, 122, 3.4),
    dot(180, 84, 4),
    ...panel(R(128, 14, 58, 26, 8)),
    soft('M137 24 h26 M137 31 h40'),
    dot(26, 40, 2),
  ],
  layers: [
    tint('M100 32 L178 72 L100 112 L22 72 Z'),
    ...panel('M100 104 L170 138 L100 172 L30 138 Z', 'soft'),
    ...panel('M100 76 L170 110 L100 144 L30 110 Z'),
    ...panel('M100 48 L170 82 L100 116 L30 82 Z'),
    acc('M100 48 L170 82 L100 116 L30 82 Z'),
    soft('M72 82 L100 68 L128 82 L100 96 Z'),
    dash('M30 82 v56 M170 82 v56 M100 116 v56'),
    dot(100, 48, 3.4),
    dot(170, 82, 2.6),
    dot(30, 82, 2.6),
    acc(SPARK(166, 30, 7)),
  ],
  auth: [
    tint(R(68, 18, 112, 104, 22)),
    ...panel(R(22, 32, 116, 140, 16)),
    line(C(80, 68, 13)),
    line('M58 104 a22 17 0 0 1 44 0'),
    ...panel(R(36, 114, 88, 18, 9), 'soft'),
    soft(`${C(48, 123, 2)} ${C(57, 123, 2)} ${C(66, 123, 2)} ${C(75, 123, 2)}`),
    tint(R(36, 142, 88, 18, 9)),
    acc(R(36, 142, 88, 18, 9)),
    ...panel(C(150, 124, 28)),
    tint(R(138, 120, 24, 20, 5)),
    acc(R(138, 120, 24, 20, 5)),
    acc('M143 120 v-6 a7 7 0 0 1 14 0 v6'),
    soft('M150 128 v4'),
    soft('M150 30 a16 16 0 0 1 16 16 M146 38 a10 10 0 0 1 10 10 M158 22 a26 26 0 0 1 20 22'),
    dot(178, 84, 2),
    dot(14, 60, 2),
  ],
  key: [
    tint(R(108, 22, 76, 84, 22)),
    ...panel(R(118, 30, 60, 72, 14)),
    acc(C(148, 56, 8)),
    acc('M148 64 v16'),
    tint(C(148, 56, 8)),
    ...panel(C(56, 122, 32)),
    soft(C(56, 122, 12)),
    line('M88 122 h84'),
    line('M146 122 v16 h10 v-16 M164 122 v22'),
    dash('M148 88 C148 104 128 108 112 112'),
    acc(SPARK(32, 48, 8)),
    dot(100, 82, 2.4),
    dot(184, 160, 2),
  ],
  car: [
    tint(R(44, 52, 124, 58, 29)),
    tint(E(98, 148, 76, 6)),
    ...panel('M22 134 a4 4 0 0 1 -4 -4 v-14 a8 8 0 0 1 8 -8 h22 l24 -26 a8 8 0 0 1 6 -3 h46 a8 8 0 0 1 6 3 l22 26 h16 a8 8 0 0 1 8 8 v10 a8 8 0 0 1 -8 8 z'),
    soft('M78 88 h22 v18 h-40 z M108 88 h20 l14 18 h-34 z'),
    ...panel(C(48, 134, 14)),
    ...panel(C(146, 134, 14)),
    acc(`${C(48, 134, 5)} ${C(146, 134, 5)}`),
    tint('M178 114 l14 -6 v18 l-14 -4 z'),
    line('M8 164 h184'),
    dash('M16 178 h168'),
    acc('M2 100 h14 M6 114 h10'),
    ...panel(R(124, 16, 62, 30, 9)),
    acc('M133 36 q10 -14 22 -4 t20 -6'),
    dot(133, 36, 2.4),
    dot(175, 26, 2.4),
  ],
  rocket: [
    tint(C(148, 54, 22)),
    soft(C(148, 54, 22)),
    ...panel('M100 22 C124 42 130 78 124 116 h-48 C70 78 76 42 100 22 z'),
    tint(C(100, 68, 10)),
    acc(C(100, 68, 10)),
    soft('M80 96 h40'),
    ...panel('M76 98 l-20 26 v16 l22 -12 z', 'soft'),
    ...panel('M124 98 l20 26 v16 l-22 -12 z', 'soft'),
    line('M86 116 v10 h28 v-10'),
    tint('M90 132 q10 30 10 44 q0 -14 10 -44 z'),
    acc('M90 132 q10 30 10 44 q0 -14 10 -44 z'),
    soft('M54 176 a10 10 0 0 1 18 -6 a12 12 0 0 1 22 4 M112 174 a12 12 0 0 1 22 -4 a10 10 0 0 1 16 8'),
    acc(SPARK(36, 48, 8)),
    acc(SPARK(168, 140, 5)),
    dot(52, 112, 2),
    dot(176, 96, 2),
  ],
  chat: [
    tint(R(22, 22, 116, 84, 18)),
    ...panel('M42 30 h84 a14 14 0 0 1 14 14 v42 a14 14 0 0 1 -14 14 h-56 l-22 18 v-18 h-6 a14 14 0 0 1 -14 -14 v-42 a14 14 0 0 1 14 -14 z'),
    soft('M46 52 h66 M46 66 h48 M46 80 h58'),
    ...panel('M88 108 h80 a14 14 0 0 1 14 14 v30 a14 14 0 0 1 -14 14 h-6 v16 l-20 -16 h-54 a14 14 0 0 1 -14 -14 v-30 a14 14 0 0 1 14 -14 z', 'accent'),
    dot(112, 137, 3.4),
    dot(128, 137, 3.4),
    dot(144, 137, 3.4),
    soft(`${C(20, 150, 10)} M12 168 a10 8 0 0 1 16 0`),
    acc(SPARK(164, 46, 9)),
    dot(182, 80, 2),
  ],
  analytics: [
    tint(R(30, 16, 150, 70, 20)),
    ...panel(R(14, 28, 172, 146, 16)),
    soft('M48 28 v146'),
    soft('M24 48 h14 M24 60 h14 M24 72 h10'),
    ...panel(R(58, 40, 56, 36, 8), 'soft'),
    ...panel(R(120, 40, 56, 36, 8), 'soft'),
    acc('M66 64 h22 M128 64 h30'),
    soft('M66 52 h14 M128 52 h12'),
    soft('M58 110 h118 M58 134 h118'),
    tint('M58 160 L80 136 L102 144 L128 108 L176 96 V160 Z'),
    acc('M58 160 L80 136 L102 144 L128 108 L176 96'),
    dot(128, 108, 3.6),
    dash('M128 112 v48'),
  ],
  cloud: [
    tint('M68 116 a24 24 0 0 1 0 -48 a38 38 0 0 1 72 -8 a28 28 0 0 1 8 56 z'),
    ...panel('M50 122 a26 26 0 0 1 0 -52 a40 40 0 0 1 76 -8 a30 30 0 0 1 8 60 z'),
    acc('M80 110 v-28 M72 90 l8 -8 l8 8'),
    acc('M104 82 v28 M96 102 l8 8 l8 -8'),
    dash('M72 122 v16 M114 122 v16'),
    ...panel(R(54, 138, 80, 16, 6)),
    ...panel(R(54, 158, 80, 16, 6), 'soft'),
    dot(66, 146, 2.4),
    dot(66, 166, 2.4),
    soft('M100 146 h24 M100 166 h24'),
    acc(SPARK(166, 40, 7)),
    dot(24, 40, 2),
  ],
  code: [
    tint(R(48, 18, 136, 98, 18)),
    ...panel(R(14, 34, 152, 124, 14)),
    line('M14 56 h152'),
    soft(`${C(26, 45, 2.4)} ${C(35, 45, 2.4)} ${C(44, 45, 2.4)}`),
    soft('M26 74 h6 M26 86 h6 M26 98 h6 M26 110 h6 M26 122 h6'),
    soft('M42 74 h34 M50 86 h56 M50 98 h28 M58 110 h44 M42 122 h16'),
    acc('M84 74 h36 M86 98 h30'),
    ...panel(R(104, 118, 82, 60, 12)),
    acc('M116 138 l7 6 l-7 6 M130 150 h16'),
    soft('M116 164 h48'),
    acc(SPARK(176, 30, 7)),
    dot(150, 84, 2.4),
  ],
  payment: [
    tint(R(66, 24, 118, 80, 20)),
    ...panel(R(56, 34, 120, 76, 14), 'soft'),
    ...panel(R(18, 60, 126, 82, 14)),
    soft('M18 84 h126'),
    tint(R(32, 96, 22, 16, 4)),
    acc(R(32, 96, 22, 16, 4)),
    soft('M32 126 h18 M58 126 h18 M84 126 h18'),
    soft(`${C(118, 104, 9)} ${C(130, 104, 9)}`),
    ...panel(C(150, 148, 26)),
    tint(C(150, 148, 18)),
    acc('M140 148 l7 7 l14 -14'),
    soft('M66 74 a6 6 0 0 1 0 8 M72 70 a12 12 0 0 1 0 16'),
    dot(186, 40, 2),
    dot(22, 160, 2),
  ],
  calendar: [
    tint(R(64, 18, 120, 98, 20)),
    ...panel(R(16, 34, 136, 136, 16)),
    line('M16 66 h136'),
    line('M50 24 v20 M118 24 v20'),
    soft(
      [0, 1, 2, 3, 4]
        .flatMap((cx) => [0, 1, 2, 3].map((cy) => C(36 + cx * 24, 86 + cy * 22, 2.2)))
        .join(' '),
    ),
    tint(R(73, 98, 22, 20, 6)),
    acc(R(73, 98, 22, 20, 6)),
    ...panel(R(110, 112, 76, 52, 12)),
    tint(R(120, 124, 6, 28, 3)),
    soft('M134 128 h40 M134 138 h28 M134 148 h34'),
    dash('M95 108 C112 108 118 116 120 124'),
    dot(176, 30, 2),
  ],
  search: [
    tint(R(14, 30, 120, 110, 28)),
    ...panel(R(98, 22, 88, 28, 9), 'soft'),
    ...panel(R(98, 58, 88, 28, 9), 'accent'),
    ...panel(R(98, 94, 88, 28, 9), 'soft'),
    soft('M108 32 h42 M108 40 h60 M108 104 h50 M108 112 h34'),
    acc('M108 68 h46 M108 76 h30'),
    ...panel(C(70, 96, 40)),
    acc('M48 84 a26 26 0 0 1 18 -14'),
    line('M98 124 l38 38 a6 6 0 0 1 -8 8 l-38 -38'),
    acc(SPARK(30, 166, 7)),
    dot(178, 140, 2),
  ],
  idea: [
    tint(C(100, 82, 46)),
    ...panel('M78 116 C54 98 56 50 100 46 C144 50 146 98 122 116 v14 h-44 z'),
    tint('M90 116 v-22 l10 10 l10 -10 v22 z'),
    acc('M90 116 v-22 l10 10 l10 -10 v22'),
    line('M80 140 h40 M84 150 h32 M92 160 h16'),
    soft('M100 18 v12 M48 38 l9 9 M152 38 l-9 9 M28 86 h12 M160 86 h12'),
    acc(SPARK(160, 132, 8)),
    acc(SPARK(36, 136, 5)),
    ...panel(R(126, 152, 58, 28, 9)),
    soft('M136 162 h30 M136 170 h18'),
    dot(60, 110, 2),
  ],
  team: [
    tint(R(36, 60, 128, 86, 30)),
    ...panel(R(16, 66, 52, 76, 14), 'soft'),
    ...panel(R(132, 66, 52, 76, 14), 'soft'),
    ...panel(R(70, 42, 60, 100, 16)),
    acc(R(70, 42, 60, 100, 16)),
    line(`${C(42, 92, 9)} ${C(158, 92, 9)}`),
    soft('M28 128 a14 12 0 0 1 28 0 M144 128 a14 12 0 0 1 28 0'),
    line(C(100, 76, 13)),
    line('M80 120 a20 16 0 0 1 40 0'),
    dash('M42 142 v18 h116 v-18 M100 142 v18'),
    dot(100, 160, 3.4),
    dot(42, 160, 2.4),
    dot(158, 160, 2.4),
    acc(SPARK(164, 34, 7)),
  ],
  mail: [
    tint(R(64, 20, 118, 88, 20)),
    ...panel(R(42, 26, 96, 78, 8), 'soft'),
    soft('M54 40 h54 M54 50 h70 M54 60 h40'),
    ...panel(R(18, 62, 140, 98, 14)),
    line('M22 68 l66 50 l66 -50'),
    soft('M22 156 l50 -40 M154 156 l-50 -40'),
    tint(C(154, 60, 13)),
    acc(C(154, 60, 13)),
    acc('M154 55 v10'),
    tint('M150 152 l34 -16 l-14 34 l-6 -12 z'),
    acc('M150 152 l34 -16 l-14 34 l-6 -12 z M164 158 l20 -22'),
    dash('M112 182 q18 -2 34 -18'),
    dot(26, 40, 2),
  ],
  location: [
    tint(R(70, 20, 104, 88, 24)),
    ...panel('M16 68 l52 -18 l56 18 l52 -18 v108 l-52 18 l-56 -18 l-52 18 z'),
    soft('M68 50 v108 M124 68 v108'),
    acc('M34 146 C56 124 70 158 96 134'),
    dash('M96 134 C112 120 122 118 130 100'),
    dot(34, 146, 3.6),
    tint('M130 98 C118 82 106 70 106 56 a24 24 0 0 1 48 0 c0 14 -12 26 -24 42 z'),
    acc('M130 98 C118 82 106 70 106 56 a24 24 0 0 1 48 0 c0 14 -12 26 -24 42 z'),
    acc(C(130, 56, 7)),
    ...panel(R(22, 14, 64, 28, 9)),
    soft('M32 24 h30 M32 32 h44'),
    dot(184, 120, 2),
  ],
  media: [
    tint(R(38, 20, 146, 98, 20)),
    ...panel(R(14, 36, 156, 108, 14)),
    soft('M72 168 h40 M92 144 v24'),
    tint(C(92, 84, 22)),
    acc(C(92, 84, 22)),
    acc('M86 74 v20 l16 -10 z'),
    soft('M28 128 h128'),
    acc('M28 128 h50'),
    dot(78, 128, 3.6),
    ...panel(R(126, 100, 62, 44, 10)),
    soft('M134 136 l12 -12 l8 8 l10 -10 l16 16'),
    acc(C(170, 112, 3)),
    acc(SPARK(30, 20, 7)),
  ],
  database: [
    tint(R(20, 30, 120, 140, 30)),
    ...panel('M28 44 v108 a44 14 0 0 0 88 0 v-108'),
    tint(E(72, 44, 44, 14)),
    line(E(72, 44, 44, 14)),
    soft('M28 80 a44 14 0 0 0 88 0 M28 116 a44 14 0 0 0 88 0'),
    dot(42, 98, 2.4),
    dot(42, 134, 2.4),
    soft('M54 98 h20 M54 134 h20'),
    dash('M116 100 h20'),
    ...panel(R(136, 64, 50, 72, 11)),
    acc('M148 122 v-12 M160 122 v-24 M172 122 v-18'),
    soft('M146 76 h30'),
    acc(SPARK(166, 30, 7)),
  ],
  settings: [
    tint(C(84, 92, 52)),
    ...panel(GEAR(84, 96, 42, 54, 10)),
    soft(C(84, 96, 30)),
    tint(C(84, 96, 13)),
    acc(C(84, 96, 13)),
    ...panel(GEAR(154, 46, 15, 21, 8), 'soft'),
    soft(C(154, 46, 6)),
    ...panel(R(112, 128, 74, 50, 12)),
    soft('M124 144 h50 M124 162 h50'),
    dot(152, 144, 4),
    dot(136, 162, 4),
    dot(22, 166, 2),
  ],
  marketing: [
    tint(R(26, 40, 120, 96, 28)),
    ...panel('M36 80 h24 l74 -36 v108 l-74 -36 h-24 a8 8 0 0 1 -8 -8 v-20 a8 8 0 0 1 8 -8 z'),
    soft('M60 80 v36'),
    ...panel('M48 116 l10 40 h16 l-8 -40', 'soft'),
    acc('M150 82 a22 22 0 0 1 0 32 M162 70 a40 40 0 0 1 0 56'),
    ...panel(R(122, 12, 64, 30, 9)),
    acc('M134 30 c-4 -4 -6 -8 -2 -11 c3 -2 6 0 7 2 c1 -2 4 -4 7 -2 c4 3 2 7 -2 11 l-5 4 z'),
    soft('M154 24 h24 M154 32 h14'),
    dot(170, 150, 2.6),
    dot(184, 132, 2),
    acc(SPARK(176, 170, 6)),
  ],
  health: [
    tint('M112 150 C76 126 52 104 52 78 a28 28 0 0 1 60 -12 a28 28 0 0 1 60 12 c0 26 -24 48 -60 72 z'),
    ...panel('M96 166 C56 138 28 114 28 84 a32 32 0 0 1 68 -14 a32 32 0 0 1 68 14 c0 30 -28 54 -68 82 z'),
    acc('M14 108 h40 l10 -20 l14 40 l12 -32 l8 12 h46'),
    dot(144, 108, 3.4),
    ...panel(R(122, 12, 64, 30, 9)),
    acc('M130 30 h8 l4 -8 l6 14 l4 -6 h10'),
    soft('M166 24 h12 M166 32 h8'),
    acc('M28 24 v16 M20 32 h16'),
    dot(178, 150, 2),
  ],
  education: [
    tint(R(30, 26, 140, 80, 30)),
    ...panel('M100 30 L180 64 L100 98 L20 64 Z'),
    ...panel('M54 82 v32 c0 12 22 22 46 22 s46 -10 46 -22 v-32', 'line'),
    soft('M100 64 l58 8'),
    acc('M158 72 v36'),
    tint('M152 108 h12 l-6 14 z'),
    acc('M152 108 h12 l-6 14 z'),
    ...panel(R(36, 148, 128, 14, 5), 'soft'),
    ...panel(R(46, 162, 108, 14, 5)),
    acc('M58 162 v14'),
    acc(SPARK(36, 30, 7)),
    dot(176, 140, 2),
  ],
  delivery: [
    tint(R(14, 40, 110, 80, 22)),
    ...panel('M14 56 h96 v80 h-96 z'),
    ...panel('M110 80 h36 l26 28 v28 h-62 z'),
    soft('M120 88 h22 l16 18 h-38 z'),
    tint(R(42, 74, 40, 34, 4)),
    acc(R(42, 74, 40, 34, 4)),
    acc('M62 74 v12'),
    ...panel(C(40, 140, 13)),
    ...panel(C(144, 140, 13)),
    acc(`${C(40, 140, 4)} ${C(144, 140, 4)}`),
    line('M6 168 h188'),
    dash('M14 182 h172'),
    ...panel(R(126, 14, 60, 40, 10)),
    acc('M156 44 C150 36 144 30 144 25 a12 12 0 0 1 24 0 c0 5 -6 11 -12 19 z'),
    soft('M134 26 h4'),
  ],
  travel: [
    tint(R(50, 30, 100, 130, 40)),
    soft('M16 150 a10 10 0 0 1 16 -8 a14 14 0 0 1 26 2 M140 60 a10 10 0 0 1 16 -8 a14 14 0 0 1 26 2'),
    ...panel('M100 18 c6 0 10 8 10 18 v40 l60 32 v14 l-60 -16 v34 l16 12 v10 l-26 -8 l-26 8 v-10 l16 -12 v-34 l-60 16 v-14 l60 -32 v-40 c0 -10 4 -18 10 -18 z'),
    soft('M100 36 v54'),
    dash('M100 168 C96 180 70 186 40 180'),
    dot(40, 180, 3.4),
    acc(SPARK(166, 136, 7)),
    dot(30, 76, 2),
  ],
  home: [
    tint(R(56, 26, 124, 100, 26)),
    ...panel('M48 84 v80 h104 v-80 L100 40 z'),
    line('M30 98 L100 40 L170 98'),
    line('M134 68 v-24 h14 v36'),
    soft(`${R(60, 102, 22, 22, 4)} ${R(118, 102, 22, 22, 4)} M71 102 v22 M129 102 v22`),
    tint('M88 164 v-38 a12 12 0 0 1 24 0 v38 z'),
    acc('M88 164 v-38 a12 12 0 0 1 24 0 v38'),
    line('M14 164 h172'),
    soft('M168 164 v-22 M168 142 a12 14 0 1 1 0.1 0'),
    dot(106, 146, 2),
    acc(SPARK(30, 40, 7)),
  ],
  ai: [
    tint(R(48, 44, 104, 104, 28)),
    soft('M76 50 v-18 M100 50 v-18 M124 50 v-18 M76 150 v18 M100 150 v18 M124 150 v18'),
    soft('M50 76 h-18 M50 100 h-18 M50 124 h-18 M150 76 h18 M150 100 h18 M150 124 h18'),
    ...panel(R(50, 50, 100, 100, 16)),
    soft(R(64, 64, 72, 72, 10)),
    tint(SPARK(100, 100, 24)),
    acc(SPARK(100, 100, 24)),
    acc(SPARK(124, 78, 7)),
    dash('M32 76 C16 76 14 40 40 32 M168 124 C184 124 186 160 160 168'),
    dot(40, 32, 3),
    dot(160, 168, 3),
    dot(32, 124, 2),
  ],
};

/** Names shown in the picker (the stored name stays the id). */
export const LINEART_LABELS: Record<LineArtName, string> = {
  speed: 'Speed',
  mobile: 'Mobile',
  security: 'Security',
  cms: 'Website',
  growth: 'Growth',
  commerce: 'Shop',
  globe: 'Global',
  layers: 'Layers',
  auth: 'Sign-in',
  key: 'Access key',
  car: 'Car',
  rocket: 'Launch',
  chat: 'Chat',
  analytics: 'Dashboard',
  cloud: 'Cloud',
  code: 'Code',
  payment: 'Payment',
  calendar: 'Calendar',
  search: 'Search',
  idea: 'Idea',
  team: 'Team',
  mail: 'Email',
  location: 'Location',
  media: 'Video',
  database: 'Data',
  settings: 'Settings',
  marketing: 'Marketing',
  health: 'Health',
  education: 'Education',
  delivery: 'Delivery',
  travel: 'Travel',
  home: 'Home',
  ai: 'AI',
};

/**
 * A line drawing: a built-in one by name, or the PM's own (`art`: path data only, made safe by cleanArt). Strokes
 * take the slide's text color, accent parts its accent color; each path draws itself in on premium slides.
 */
const DRAWN = new Set<Tone>(['line', 'soft', 'accent']);

const TONE_CLASS: Record<Tone, string | undefined> = {
  line: undefined,
  soft: 'la-soft',
  accent: 'la-accent',
  dash: 'la-dash',
  glass: 'la-glass',
  tint: 'la-tint',
  dot: 'la-dot',
};

/**
 * A line drawing: a built-in one by name, or the PM's own (`art`: path data only, made safe by cleanArt). Lines take
 * the slide's text color, accent parts its accent color; on premium slides lines draw themselves in, fills fade in.
 */
const HEX = /^#[0-9a-f]{3,8}$/i;

export function LineArt({
  name,
  art,
  line,
  accent,
  weight,
}: {
  name: LineArtName;
  art?: CustomArt;
  /** Own line / accent color (hex); unset = the slide's. */
  line?: string;
  accent?: string;
  /** Line weight multiplier. */
  weight?: number;
}): ReactElement {
  const own = art?.paths?.length ? art : undefined;
  // Line weight follows the drawing's own box (the built-ins are drawn in 200 × 200).
  const vbW = Number((own?.viewBox ?? ART_VIEWBOX).split(/[\s,]+/)[2]) || 200;
  const k = Math.round((vbW / 200) * 1000) / 1000;
  const parts: D = own
    ? own.paths
        .filter((p) => cleanPathData(p.d))
        .map((p) => ({ d: p.d, t: (p.tone ?? (p.accent ? 'accent' : 'line')) as Tone }))
    : (ART[name] ?? ART.globe);
  return (
    <svg
      className={own ? 'lineart is-own' : 'lineart'}
      viewBox={own?.viewBox ?? ART_VIEWBOX}
      fill="none"
      style={
        {
          ...(k !== 1 && { '--la-k': k }),
          ...(line && HEX.test(line) && { '--fg': line }),
          ...(accent && HEX.test(accent) && { '--accent': accent }),
          ...(weight && weight !== 1 && { '--la-w': Math.min(3, Math.max(0.5, weight)) }),
        } as CSSProperties
      }
      aria-hidden
    >
      {parts.map((part, i) => (
        <path
          key={i}
          d={part.d}
          // Lines draw themselves in (dash animation over a length of 1); fills, dots and dashed lines fade in.
          pathLength={DRAWN.has(part.t) ? 1 : undefined}
          className={TONE_CLASS[part.t]}
          style={{ ['--i' as string]: i }}
        />
      ))}
    </svg>
  );
}
