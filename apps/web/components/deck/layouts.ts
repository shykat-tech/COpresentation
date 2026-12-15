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
  brandHero: {
    variants: [
      { value: 'staggered', label: 'Staggered', hint: 'CO top left, design lower right' },
      { value: 'stacked', label: 'Stacked', hint: 'Both words on the left, one above the other' },
      { value: 'centered', label: 'Centered', hint: 'Everything on the middle line' },
    ],
  },
  contents: {
    variants: [
      { value: 'list', label: 'List', hint: 'Number, section and description in rows' },
      { value: 'grid', label: 'Two columns', hint: 'Sections in two columns' },
      { value: 'big', label: 'Big numbers', hint: 'Large numbers, section names only' },
    ],
  },
  services: {
    variants: [
      { value: 'columns', label: 'Columns', hint: 'One column per service' },
      { value: 'cards', label: 'Cards', hint: 'Each service on its own card' },
      { value: 'rows', label: 'Rows', hint: 'One row per service, its items alongside' },
    ],
  },
  brief: {
    variants: [
      { value: 'columns', label: 'Columns', hint: 'One card per audience, side by side' },
      { value: 'rows', label: 'Rows', hint: 'One row per audience: asks, lands, wants across' },
    ],
  },
  tone: {
    variants: [
      { value: 'pair', label: 'Side by side', hint: 'Options next to each other' },
      { value: 'stack', label: 'Stacked', hint: 'One option per row' },
      { value: 'split', label: 'Split', hint: 'Title and note left, options right' },
    ],
  },
  whatWeBuild: {
    variants: [
      { value: 'cards', label: 'Cards', hint: 'Options side by side' },
      { value: 'rows', label: 'Rows', hint: 'One option per row' },
      { value: 'split', label: 'Split', hint: 'Title left, options stacked right' },
    ],
  },
  features: {
    variants: [
      { value: 'cards', label: 'Cards', hint: 'Stats on cards, side by side' },
      { value: 'open', label: 'Open', hint: 'No cards: big numbers over a thin line' },
      { value: 'rows', label: 'Rows', hint: 'One stat per row' },
      { value: 'split', label: 'Split', hint: 'Title left, stats stacked right' },
    ],
  },
  feature: {
    variants: [
      { value: 'split', label: 'Split', hint: 'Text left, line art right' },
      { value: 'reverse', label: 'Reversed', hint: 'Line art left, text right' },
      { value: 'centered', label: 'Centered', hint: 'Text centered, line art faint behind' },
    ],
  },
  sitemap: {
    variants: [
      { value: 'tree', label: 'Tree', hint: 'Home on top, sections below' },
      { value: 'cards', label: 'Cards', hint: 'Each section on a card' },
      { value: 'list', label: 'List', hint: 'One row per section, its pages alongside' },
    ],
  },
  workflow: {
    variants: [
      { value: 'chevrons', label: 'Chevrons', hint: 'Phases as arrows, steps below' },
      { value: 'timeline', label: 'Timeline', hint: 'One row per phase' },
      { value: 'cards', label: 'Cards', hint: 'Each phase on a card' },
    ],
  },
  budget: {
    variants: [
      { value: 'full', label: 'Full width', hint: 'Title above the table' },
      { value: 'split', label: 'Split', hint: 'Title left, table right' },
    ],
  },
  terms: {
    variants: [
      { value: 'two', label: 'Two columns', hint: 'Terms in two columns' },
      { value: 'one', label: 'One column', hint: 'A single readable column' },
      { value: 'numbered', label: 'Numbered', hint: 'Numbered terms in two columns' },
    ],
  },
  cover: {
    variants: [
      {
        value: 'auto',
        label: 'Auto',
        hint: 'Follows the slide style: split for Premium/Immersive, centered for Regular',
      },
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
      { value: 'grid', label: 'Grid', hint: 'Cards side by side' },
      { value: 'showcase', label: 'Spotlight', hint: 'One large with its story; the others wait beside it' },
      { value: 'list', label: 'List', hint: 'Image and details in rows' },
      { value: 'focus', label: 'One at a time', hint: 'Big, with arrows: walk through each pick' },
      { value: 'mood', label: 'Moodboard', hint: 'Frameless pictures in a bento wall' },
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
  caseStudy: {
    variants: [
      { value: 'split', label: 'Split', hint: 'Text left, devices on the project color right' },
      { value: 'bleed', label: 'Bleed', hint: 'Image fills the right side, edge to edge' },
      { value: 'full', label: 'Full', hint: 'Image behind the whole slide, text over it' },
      { value: 'centered', label: 'Centered', hint: 'Title on top, image below' },
      { value: 'image', label: 'Image only', hint: 'Just the image, full slide: no text, shading or logo' },
    ],
  },
  caseGallery: {
    variants: [
      { value: 'feature-left', label: 'Big left', hint: 'One large image left, two stacked right (3 images)' },
      { value: 'feature-right', label: 'Big right', hint: 'Two stacked left, one large image right (3 images)' },
      { value: 'duo', label: 'Two', hint: 'Two images side by side' },
      { value: 'trio', label: 'Three', hint: 'Three images in a row' },
      { value: 'grid', label: 'Grid', hint: 'Four images, two by two' },
      { value: 'single', label: 'One', hint: 'One image, full slide' },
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
    : (opts?.variants[0]?.value ?? 'default');
  return { variant, borders: slide.layout?.borders !== false, art: slide.layout?.art !== false };
}
