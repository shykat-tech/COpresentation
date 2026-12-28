/**
 * Font library: the typefaces a PM can pick for a text, or for the whole deck (theme.fonts).
 * All are bundled with the app (npm @fontsource packages), so nothing loads from a font CDN when presenting.
 * 'display' and 'body' are the deck's own heading / text fonts (Poppins / Inter Tight unless theme.fonts changes them).
 */
export type FontGroup = 'Sans' | 'Serif' | 'Display' | 'Mono' | 'Handwritten';

export interface FontDef {
  id: string;
  label: string;
  /** CSS font-family value (with fallbacks). */
  family: string;
  group: FontGroup;
}

export const FONTS: FontDef[] = [
  { id: 'poppins', label: 'Poppins', family: "'Poppins', system-ui, sans-serif", group: 'Sans' },
  { id: 'inter', label: 'Inter', family: "'Inter Variable', system-ui, sans-serif", group: 'Sans' },
  { id: 'inter-tight', label: 'Inter Tight', family: "'Inter Tight Variable', system-ui, sans-serif", group: 'Sans' },
  { id: 'dm-sans', label: 'DM Sans', family: "'DM Sans Variable', system-ui, sans-serif", group: 'Sans' },
  { id: 'manrope', label: 'Manrope', family: "'Manrope Variable', system-ui, sans-serif", group: 'Sans' },
  {
    id: 'plus-jakarta-sans',
    label: 'Plus Jakarta Sans',
    family: "'Plus Jakarta Sans Variable', system-ui, sans-serif",
    group: 'Sans',
  },
  { id: 'outfit', label: 'Outfit', family: "'Outfit Variable', system-ui, sans-serif", group: 'Sans' },
  { id: 'sora', label: 'Sora', family: "'Sora Variable', system-ui, sans-serif", group: 'Sans' },
  { id: 'montserrat', label: 'Montserrat', family: "'Montserrat Variable', system-ui, sans-serif", group: 'Sans' },
  {
    id: 'space-grotesk',
    label: 'Space Grotesk',
    family: "'Space Grotesk Variable', system-ui, sans-serif",
    group: 'Sans',
  },
  {
    id: 'playfair-display',
    label: 'Playfair Display',
    family: "'Playfair Display Variable', Georgia, serif",
    group: 'Serif',
  },
  { id: 'fraunces', label: 'Fraunces', family: "'Fraunces Variable', Georgia, serif", group: 'Serif' },
  { id: 'lora', label: 'Lora', family: "'Lora Variable', Georgia, serif", group: 'Serif' },
  { id: 'instrument-serif', label: 'Instrument Serif', family: "'Instrument Serif', Georgia, serif", group: 'Serif' },
  { id: 'archivo', label: 'Archivo', family: "'Archivo Variable', system-ui, sans-serif", group: 'Display' },
  { id: 'syne', label: 'Syne', family: "'Syne Variable', system-ui, sans-serif", group: 'Display' },
  { id: 'unbounded', label: 'Unbounded', family: "'Unbounded Variable', system-ui, sans-serif", group: 'Display' },
  { id: 'bebas-neue', label: 'Bebas Neue', family: "'Bebas Neue', Impact, sans-serif", group: 'Display' },
  {
    id: 'jetbrains-mono',
    label: 'JetBrains Mono',
    family: "'JetBrains Mono Variable', ui-monospace, monospace",
    group: 'Mono',
  },
  { id: 'caveat', label: 'Caveat', family: "'Caveat Variable', cursive", group: 'Handwritten' },
];

export const FONT_GROUPS: FontGroup[] = ['Sans', 'Serif', 'Display', 'Mono', 'Handwritten'];

export function fontById(id: string | undefined): FontDef | undefined {
  return id ? FONTS.find((f) => f.id === id) : undefined;
}

/**
 * CSS font-family for a TextStyle.font value: 'display' / 'body' = the deck's heading / text font
 * (CSS vars, so theme.fonts applies), a library id = that font. Unknown ids follow the design.
 */
export function fontFamily(font: string | undefined): string | undefined {
  if (!font) return undefined;
  if (font === 'display') return 'var(--font-display)';
  if (font === 'body') return 'var(--font-ui)';
  return fontById(font)?.family;
}
