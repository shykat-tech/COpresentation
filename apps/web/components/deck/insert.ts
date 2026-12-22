import type { DeckElement, ShapeKind } from '@pm-deck/shared';
import { qrDataUrl } from '@/lib/qr';

export type InsertKind = 'heading' | 'text' | 'image' | 'icon' | 'lineart' | 'qr' | 'table' | 'chart' | 'embed' | 'widget' | ShapeKind;

/**
 * A new free element, roughly centred (each next one a little lower-right so they don't stack exactly).
 * Boxes are offsets from the slide's top-left: x % of width, y % of height.
 */
export function newFreeElement(kind: InsertKind, n: number): DeckElement {
  const k = (n % 6) * 2;
  switch (kind) {
    case 'heading':
      return { kind: 'text', role: 'title', value: 'Your heading', box: { x: 25 + k, y: 38 + k, w: 50 } };
    case 'text':
      return { kind: 'text', role: 'body', value: 'Your text', box: { x: 32 + k, y: 44 + k, w: 36 } };
    case 'image':
      return { kind: 'image', src: '', alt: '', frame: 'none', box: { x: 34 + k, y: 28 + k, w: 32 } };
    case 'qr': {
      const qr = { url: 'https://co.design' };
      // Square: 14% of 1280 wide = 179px.
      return { kind: 'image', src: qrDataUrl(qr), alt: 'QR code', frame: 'none', qr, box: { x: 43 + k, y: 32 + k, w: 14 } };
    }
    case 'table':
      return {
        kind: 'table',
        rows: [
          ['Phase', 'What we do', 'Weeks'],
          ['Discovery', 'Workshops, research, sitemap', '2'],
          ['Design', 'Wireframes, UI, prototype', '4'],
          ['Build', 'Development, CMS, QA', '6'],
        ],
        look: 'lines',
        box: { x: 20 + k, y: 26 + k, w: 60, h: 44 },
      };
    case 'chart':
      return {
        kind: 'chart',
        type: 'column',
        labels: ['2022', '2023', '2024', '2025'],
        series: [{ name: 'Online sales', values: [120, 180, 260, 410] }],
        suffix: 'k',
        box: { x: 25 + k, y: 22 + k, w: 50, h: 56 },
      };
    case 'embed':
      return { kind: 'embed', url: '', radius: 1, box: { x: 25 + k, y: 22 + k, w: 50, h: 50 } };
    case 'widget':
      return { kind: 'widget', name: 'Interactive', html: '', box: { x: 20 + k, y: 16 + k, w: 60, h: 68 } };
    case 'icon':
      return { kind: 'icon', name: 'sparkles', box: { x: 48 + k, y: 45 + k } };
    case 'lineart':
      // Square: 20% of 1280 = 256px.
      return { kind: 'lineart', name: 'idea', box: { x: 40 + k, y: 24 + k, w: 20 } };
    case 'rect':
      return { kind: 'shape', shape: 'rect', fill: 'accent', radius: 0.6, box: { x: 38 + k, y: 32 + k, w: 24, h: 36 } };
    case 'circle':
      return { kind: 'shape', shape: 'circle', fill: 'accent', box: { x: 42 + k, y: 34 + k, w: 16, h: 28.44 } };
    case 'pill':
      return { kind: 'shape', shape: 'pill', fill: 'accent', box: { x: 40 + k, y: 44 + k, w: 20, h: 9 } };
    case 'line':
      return { kind: 'shape', shape: 'line', fill: 'fg', box: { x: 35 + k, y: 50 + k, w: 30, h: 0.5 } };
    case 'arrow':
    case 'chevron':
    case 'parallelogram':
      return { kind: 'shape', shape: kind, fill: 'accent', box: { x: 39 + k, y: 38 + k, w: 22, h: 24 } };
    default:
      // Other shapes start square (18% of 1280 = 32% of 720).
      return { kind: 'shape', shape: kind, fill: 'accent', box: { x: 41 + k, y: 34 + k, w: 18, h: 32 } };
  }
}
