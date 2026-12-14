import type { BlockType, Slide } from '@pm-deck/shared';

/** Template choices per block, shown under "Layout" in the This slide panel. */
export interface BlockLayouts {
  variants: { value: string; label: string; hint?: string }[];
  /** Offer the "Borders" switch. */
  borders?: boolean;
  /** Offer the "Line art" switch. */
  art?: boolean;
}

export const LAYOUTS: Partial<Record<BlockType, BlockLayouts>> = {
  cover: {
    variants: [
      { value: 'auto', label: 'Auto', hint: 'Follows the slide style: split for Premium/Immersive, centered for Regular' },
      { value: 'split', label: 'Split', hint: 'Text left, line art right' },
      { value: 'centered', label: 'Centered', hint: 'Everything centered; line art faint behind the text' },
      { value: 'bottom', label: 'Bottom', hint: 'Editorial: title anchored bottom-left' },
      { value: 'bigtype', label: 'Big type', hint: 'A very large title across the slide' },
    ],
    art: true,
  },
  about: {
    variants: [
      { value: 'line', label: 'With line', hint: 'A line before the last word of the title' },
      { value: 'plain', label: 'Plain', hint: 'Title text only' },
    ],
  },
  contact: {
    variants: [
      { value: 'split', label: 'Split', hint: 'Details left, line art right' },
      { value: 'centered', label: 'Centered', hint: 'Details centered' },
    ],
    art: true,
  },
  awards: {
    variants: [
      { value: 'grid', label: 'Grid', hint: 'Three per row' },
      { value: 'pair', label: 'Two up', hint: 'Two large awards per row' },
      { value: 'spotlight', label: 'Spotlight', hint: 'One award large; any others listed beside it' },
      { value: 'list', label: 'List', hint: 'One row per award' },
    ],
    borders: true,
  },
  clientele: {
    variants: [
      { value: 'grid', label: 'Grid', hint: 'Logo wall with ruled lines' },
      { value: 'cards', label: 'Cards', hint: 'Each logo on its own card' },
      { value: 'open', label: 'Open', hint: 'Logos only, lots of space' },
    ],
    borders: true,
  },
  references: {
    variants: [
      { value: 'grid', label: 'Grid', hint: 'Side by side' },
      { value: 'showcase', label: 'Showcase', hint: 'First one large, the rest beside it' },
      { value: 'list', label: 'List', hint: 'Image and details in rows' },
    ],
    borders: true,
  },
  divider: {
    variants: [
      { value: 'outline', label: 'Outline', hint: 'Outlined number' },
      { value: 'solid', label: 'Solid', hint: 'Solid number' },
      { value: 'accent', label: 'Accent', hint: 'Number in the accent color' },
    ],
  },
  techStack: {
    variants: [
      { value: 'list', label: 'List', hint: 'Text beside the list' },
      { value: 'grid', label: 'Grid', hint: 'Items as cards under the title' },
    ],
    borders: true,
  },
};

/** The slide's layout with defaults filled in (first variant, borders on). */
export function layoutOf(slide: Slide): { variant: string; borders: boolean; art: boolean } {
  const opts = LAYOUTS[slide.block];
  const variant = opts?.variants.some((v) => v.value === slide.layout?.variant)
    ? slide.layout!.variant!
    : opts?.variants[0]?.value ?? 'default';
  return { variant, borders: slide.layout?.borders !== false, art: slide.layout?.art !== false };
}
