import { withClientLogos } from './clientLogos';
import { DEFAULT_SCENE, DEFAULT_TRANSITION, SCENE_NAMES } from './deck';
import type {
  ContentNode,
  Deck,
  DeckElement,
  DeckSummary,
  DeckSettings,
  ElementBox,
  Relationship,
  ScenePreset,
  SceneSettings,
  Slide,
  StyleLayer,
} from './deck';

// ---------- Content paths ----------

export function isElement(node: unknown): node is DeckElement {
  return (
    typeof node === 'object' &&
    node !== null &&
    !Array.isArray(node) &&
    typeof (node as { kind?: unknown }).kind === 'string'
  );
}

export function getAt(root: ContentNode, path: string): ContentNode | undefined {
  if (!path) return root;
  let cur: unknown = root;
  for (const key of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur as ContentNode | undefined;
}

/** Immutable set: returns a new tree with `value` written at `path`. */
export function setAt<T extends ContentNode>(root: T, path: string, value: ContentNode): T {
  const keys = path.split('.');
  const write = (node: unknown, i: number): unknown => {
    if (i === keys.length) return value;
    const key = keys[i];
    if (Array.isArray(node)) {
      const copy = node.slice();
      copy[Number(key)] = write(node[Number(key)], i + 1);
      return copy;
    }
    const obj = (node ?? {}) as Record<string, unknown>;
    return { ...obj, [key]: write(obj[key], i + 1) };
  };
  return write(root, 0) as T;
}

// ---------- Element boxes (free placement) ----------

const BOX_DEFAULTS: Required<ElementBox> = { x: 0, y: 0, w: NaN, h: NaN, scale: 1, rotate: 0, z: 0, opacity: 1 };

/** Round a box and drop fields left at their default; undefined when nothing is left (= template position). */
export function cleanBox(box: ElementBox | undefined): ElementBox | undefined {
  if (!box) return undefined;
  const out: ElementBox = {};
  for (const k of Object.keys(BOX_DEFAULTS) as (keyof ElementBox)[]) {
    const v = box[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const r = k === 'z' ? Math.round(v) : Math.round(v * 100) / 100;
    if (r !== BOX_DEFAULTS[k]) out[k] = r;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The element with a new box (cleaned); removes the field when the box is empty. */
export function withBox<T extends DeckElement>(el: T, box: ElementBox | undefined): T {
  const next = { ...el };
  const clean = cleanBox(box);
  if (clean) next.box = clean;
  else delete next.box;
  return next;
}

// ---------- Relationship presets ----------

export const RELATIONSHIP_PRESETS: Record<Relationship, Pick<DeckSettings, 'intro' | 'clientele' | 'awards'>> = {
  new: { intro: 'long', clientele: 'both', awards: 'full' },
  existing: { intro: 'short', clientele: 'local', awards: 'minimal' },
  retainer: { intro: 'off', clientele: 'off', awards: 'off' },
};

/** Slides that are actually shown, after deck settings and manual hiding. */
export function visibleSlides(deck: Deck): Slide[] {
  const s = deck.settings;
  return deck.slides.filter((slide) => {
    if (slide.hidden) return false;
    if (slide.service === 'tech' && !s.services.includes('tech')) return false;
    if (slide.service === 'design' && !s.services.includes('design')) return false;
    // Intro: Long = brand hero + about, Short = brand hero only, Custom = brand hero + custom about.
    if (slide.block === 'brandHero' && s.intro === 'off') return false;
    if (slide.block === 'about' && (s.intro === 'off' || s.intro === 'short')) return false;
    if (slide.block === 'clientele' && s.clientele === 'off') return false;
    if (slide.block === 'awards' && s.awards === 'off') return false;
    return true;
  });
}

/** The deck setting that keeps a slide out of the deck (even when the slide itself isn't hidden), and the change
 *  that would bring it back. Null when no setting hides it. */
export function settingHiding(deck: Deck, slide: Slide): { reason: string; show: Partial<DeckSettings> } | null {
  const s = deck.settings;
  if (slide.service === 'tech' && !s.services.includes('tech'))
    return { reason: 'Tech services are off', show: { services: [...s.services, 'tech'] } };
  if (slide.service === 'design' && !s.services.includes('design'))
    return { reason: 'Creative services are off', show: { services: [...s.services, 'design'] } };
  if (slide.block === 'brandHero' && s.intro === 'off') return { reason: 'Intro is off', show: { intro: 'short' } };
  if (slide.block === 'about' && s.intro === 'off') return { reason: 'Intro is off', show: { intro: 'long' } };
  if (slide.block === 'about' && s.intro === 'short') return { reason: 'Intro is short', show: { intro: 'long' } };
  if (slide.block === 'clientele' && s.clientele === 'off')
    return { reason: 'Clientele is off', show: { clientele: 'both' } };
  if (slide.block === 'awards' && s.awards === 'off') return { reason: 'Awards are off', show: { awards: 'full' } };
  return null;
}

// ---------- Visual layers ----------

const LAYER_ORDER: StyleLayer[] = ['regular', 'premium', 'immersive'];

/** Blocks that get the strongest enabled layer when style is 'auto'. */
const HERO_BLOCKS = new Set(['cover', 'brandHero', 'divider', 'whatWeBuild', 'contact']);
/** Blocks that stay calm and readable when style is 'auto'. */
const CALM_BLOCKS = new Set(['budget', 'terms', 'sitemap']);

export function resolveLayer(deck: Deck, slide: Slide): StyleLayer {
  const enabled = LAYER_ORDER.filter((l) => l === 'regular' || deck.theme.layers.includes(l));
  const strongest = enabled[enabled.length - 1];
  if (slide.style !== 'auto') {
    return enabled.includes(slide.style) ? slide.style : strongest;
  }
  if (HERO_BLOCKS.has(slide.block)) return strongest;
  if (CALM_BLOCKS.has(slide.block)) return 'regular';
  return enabled.includes(deck.theme.defaultLayer) ? deck.theme.defaultLayer : strongest;
}

// ---------- Color ----------

function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '');
  if (h.length === 3)
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]: [number, number, number]): string {
  return (
    '#' +
    [r, g, b]
      .map((v) =>
        Math.max(0, Math.min(255, Math.round(v)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

/** The deck's colors for color pickers: brand primary / secondary / neutral, then the brand kit's. */
export function deckPalette(deck: Pick<Deck, 'theme'>): string[] {
  const { primary, secondary, neutral } = deck.theme.brand;
  const all = [primary, secondary, neutral, ...(deck.theme.brandKit?.colors ?? [])];
  const seen = new Set<string>();
  return all.filter((c): c is string => {
    if (!c || !/^#[0-9a-f]{6}$/i.test(c)) return false;
    const k = c.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Mix a color toward black (amount < 0) or white (amount > 0). */
export function shade(hex: string, amount: number): string {
  const rgb = hexToRgb(hex);
  const target = amount < 0 ? 0 : 255;
  const t = Math.abs(amount);
  return toHex(rgb.map((v) => v + (target - v) * t) as [number, number, number]);
}

/** Readable text color on top of `bg`. */
export function textOn(bg: string): string {
  return contrastRatio(bg, '#ffffff') >= contrastRatio(bg, '#0b0b0c') ? '#ffffff' : '#0b0b0c';
}

/**
 * Background to use for a "full brand" slide: the brand color, darkened until
 * white text passes WCAG AA large-text contrast (3:1) or lightened for dark text.
 */
export function brandSurface(brand: string): string {
  let bg = brand;
  for (let i = 0; i < 10 && contrastRatio(bg, textOn(bg)) < 4.5; i++) {
    bg = textOn(bg) === '#ffffff' ? shade(bg, -0.12) : shade(bg, 0.12);
  }
  return bg;
}

/** Accent that stays readable on the given theme background. */
export function readableAccent(brand: string, bg: string): string {
  let c = brand;
  const lighten = luminance(bg) < 0.5;
  for (let i = 0; i < 10 && contrastRatio(c, bg) < 3; i++) {
    c = shade(c, lighten ? 0.15 : -0.15);
  }
  return c;
}

// ---------- Migration ----------

/** Scene names from the old string format (`scene: 'grid'`). */
const OLD_SCENE_NAMES: Record<string, ScenePreset> = { grid: 'silk', particles: 'mesh', orbs: 'aurora' };
/** Retired presets in the object format, mapped to the closest current one. */
const OLD_SCENES: Record<string, ScenePreset> = {
  grid: 'silk',
  orbs: 'aurora',
  contours: 'silk',
  halftone: 'mesh',
  beams: 'halo',
  chrome: 'halo',
  arc: 'halo',
  particles: 'aurora',
  glass: 'mesh',
  terrain: 'drift',
  fluid: 'aurora',
  cosmos: 'horizon',
  bloom: 'silk',
};
/** Current transitions; retired ones (dissolve, liquid, pixels, sort) load as fade. */
const TRANSITION_KINDS = new Set<string>(['cut', 'fade', 'push', 'zoom']);
const SCENE_PRESETS = new Set<ScenePreset>([...SCENE_NAMES, 'custom']);

/**
 * Bring decks saved by older versions up to the current schema, so the API and
 * the web app can always assume the latest shape.
 */
export function normalizeDeck(input: Deck): Deck {
  const slides = input.slides.map((raw) => {
    const s = { ...(raw as Slide & { brand?: string; scene?: unknown }) };
    if (!s.surface) s.surface = s.brand === 'full' ? 'brand' : 'deck';
    if (!s.accent) s.accent = s.brand === 'tint' ? 'brand' : 'neutral';
    delete s.brand;

    if (typeof s.scene === 'string' || !s.scene) {
      const name = (s.scene as string | undefined) ?? 'aurora';
      const preset = (OLD_SCENE_NAMES[name] ?? name) as ScenePreset;
      s.scene = { ...DEFAULT_SCENE, preset: SCENE_PRESETS.has(preset) ? preset : DEFAULT_SCENE.preset };
    } else {
      const { form: _form, ...sc } = s.scene as SceneSettings & { form?: unknown }; // form: retired particles option
      const preset = OLD_SCENES[sc.preset] ?? sc.preset;
      s.scene = { ...DEFAULT_SCENE, ...sc, preset: SCENE_PRESETS.has(preset) ? preset : DEFAULT_SCENE.preset };
    }

    const c = { ...s.content } as Record<string, ContentNode>;
    const emptyImg = () => ({ kind: 'image', src: '', alt: '', frame: 'none' }) as ContentNode;
    if (s.block === 'clientele') {
      // A wall that already has pictures keeps its color setting: a black logo could vanish on a dark page in color.
      const hasPictures = ['local', 'international'].some((key) =>
        ((c[key] as unknown as { logo?: { src?: string } }[] | undefined) ?? []).some((item) => item?.logo?.src),
      );
      for (const key of ['local', 'international']) {
        const list = (c[key] as ContentNode[] | undefined) ?? [];
        const items = list.map((item) => (isElement(item) ? { name: item, logo: emptyImg() } : item)) as ContentNode[];
        // Clients once set in type get their own logos, in their own colors.
        const logos = withClientLogos(items);
        c[key] = logos ?? items;
        if (logos && !hasPictures) c.logoStyle = 'original';
      }
      if (!c.logoStyle) c.logoStyle = 'mono';
    }
    if (s.block === 'awards') {
      const list = (c.items as Record<string, ContentNode>[] | undefined) ?? [];
      c.items = list.map((item) => (item.image ? item : { ...item, image: emptyImg() }));
    }
    // The design team is the Creative team: the house template's own words for it, where nobody changed them.
    if (s.block === 'references') {
      if (s.label === 'Design references') s.label = 'Creative references';
      const { eyebrow } = c;
      if (isElement(eyebrow) && eyebrow.kind === 'text' && eyebrow.value === 'Design add-on') c.eyebrow = { ...eyebrow, value: 'Creative add-on' };
    }
    if (s.transition && !TRANSITION_KINDS.has(s.transition)) s.transition = 'fade';
    s.content = c as Slide['content'];
    return s as Slide;
  });
  const transition = { ...DEFAULT_TRANSITION, ...input.theme.transition };
  if (!TRANSITION_KINDS.has(transition.kind)) transition.kind = 'fade';
  return {
    ...input,
    theme: { ...input.theme, transition },
    slides,
  };
}

/** The dashboard's view of a deck (see DeckSummary). */
function summaryTheme(theme: Deck['theme']): Deck['theme'] {
  if (!theme.scenes?.length) return theme;
  return { ...theme, scenes: theme.scenes.map((sc) => ({ ...sc, html: '' })) };
}

/** The deck's custom HTML scene a slide's scene points at (undefined when it isn't custom or is gone). */
export function customSceneOf(deck: Pick<Deck, 'theme'>, scene: Pick<SceneSettings, 'preset' | 'custom'> | undefined) {
  if (scene?.preset !== 'custom' || !scene.custom) return undefined;
  return deck.theme.scenes?.find((sc) => sc.id === scene.custom);
}

export function deckSummary(input: Deck): DeckSummary {
  const deck = normalizeDeck(input);
  const shown = visibleSlides(deck);
  return {
    id: deck.id,
    title: deck.title,
    client: deck.client,
    createdBy: deck.createdBy,
    ...(deck.createdById ? { createdById: deck.createdById } : {}),
    createdVia: deck.createdVia,
    updatedAt: deck.updatedAt,
    ...(deck.template ? { template: deck.template } : {}),
    ...(deck.templateId ? { templateId: deck.templateId } : {}),
    // Custom scene code stays out: dashboard cards draw scenes as CSS stills.
    theme: summaryTheme(deck.theme),
    settings: deck.settings,
    ...(shown[0] ? { cover: shown[0] } : {}),
    slideCount: shown.length,
  };
}
