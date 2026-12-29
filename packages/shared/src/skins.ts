/**
 * Template skins: a whole look a template carries beyond colors and fonts. A deck with `theme.skin` gets
 * the skin's page colors for dark / light pages here, and every slide the class `skin-<id>`, styled by the
 * web app's stylesheet for it (app/styles/5x-skin-<id>.css: type sizes, rules, cards, backgrounds).
 * PM changes (text style, card style, surface) still win over the skin.
 */
export interface SkinPalette {
  bg: string;
  fg: string;
  card: string;
  accent: string;
}

export interface SkinDef {
  id: string;
  name: string;
  /** Page colors for slides on dark / light pages (unset = the house colors). */
  dark?: SkinPalette;
  light?: SkinPalette;
}

export const SKINS: SkinDef[] = [
  {
    // The house template: black and white pages, large thin headings, hairlines instead of boxes.
    id: 'studio',
    name: 'COdesign',
    dark: { bg: '#0a0a0b', fg: '#f4f4f3', card: '#161618', accent: '#f4f4f3' },
    light: { bg: '#f3f3f1', fg: '#0e0e10', card: '#ffffff', accent: '#0e0e10' },
  },
  {
    // Doreen Group proposal: graphite pages, thin Poppins, grey type, soft lit backgrounds.
    id: 'graphite',
    name: 'Graphite',
    dark: { bg: '#0b0c0e', fg: '#c4c6ca', card: '#141518', accent: '#f0eee9' },
    light: { bg: '#eceae6', fg: '#1a1b1e', card: '#ffffff', accent: '#1a1b1e' },
  },
  {
    // Make Your Room proposal: black / white pages, wide Archivo headlines, hairlines, quiet line drawings.
    id: 'line',
    name: 'Line',
    dark: { bg: '#000000', fg: '#f1eeeb', card: '#0b0c10', accent: '#f1eeeb' },
    light: { bg: '#ffffff', fg: '#0a0a0a', card: '#f5f4f2', accent: '#0a0a0a' },
  },
];

export function skinById(id: string | undefined): SkinDef | undefined {
  return id ? SKINS.find((s) => s.id === id) : undefined;
}
