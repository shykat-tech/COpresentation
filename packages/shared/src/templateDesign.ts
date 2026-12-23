/**
 * AI-built templates: Claude answers a description with a `TemplateDesign` (a small, closed set of choices: fonts
 * from the library, page colors, style layers, background scenes, cards, transitions, headings), and
 * `applyTemplateDesign` puts it on a deck or template. Claude never writes CSS or shader code here; every value is
 * checked and clamped, so a design can't break a deck.
 */
import type { CardStyle, ContentNode, Deck, ScenePreset, Slide, SlideType, StyleLayer, TextElement, TransitionKind } from './deck';
import { DEFAULT_SCENE } from './deck';
import { FONTS } from './fonts';
import { slideType } from './templates';
import { walkElements } from './edit';

const PRESETS = ['aurora', 'silk', 'mesh', 'drift', 'halo'] as const;
const PAGES = ['dark', 'light', 'brand'] as const;
const LAYERS = ['regular', 'premium', 'immersive'] as const;
const TRANSITIONS = ['cut', 'fade', 'push', 'zoom'] as const;

/** How one kind of slide looks. */
export interface TypeLook {
  /** Page: the design's dark or light page color, or the client's brand color. */
  page: (typeof PAGES)[number];
  style: StyleLayer;
  /** Highlights, glows and line art in the client's brand color (else neutral). */
  accent: 'neutral' | 'brand';
  /** Live background (immersive style only shows it fully; premium softly). */
  scene: { preset: (typeof PRESETS)[number]; intensity: number; grain: number; speed: number; color?: string | null };
}

export interface TemplateDesign {
  name: string;
  /** One line on the look, shown in the templates library. */
  description: string;
  fonts: { display: string; body: string };
  /** Page colors (hex). Text contrast follows automatically. */
  pages: { dark: string; light: string };
  /** Pages of slides that follow the deck ('dark' or 'light'). */
  base: 'dark' | 'light';
  headings: { weight: number; upper: boolean };
  cards: { fill: 'none' | 'soft' | 'solid'; border: 'none' | 'line' | 'accent'; radius: number; shadow: boolean };
  /** Line art stroke weight (0.5–3). */
  lineWeight: number;
  transition: { kind: TransitionKind; duration: number };
  title: TypeLook;
  section: TypeLook;
  /** Body slides take these in turn (a rhythm of 1–4 looks). */
  body: TypeLook[];
  closing: TypeLook;
}

const LOOK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['page', 'style', 'accent', 'scene'],
  properties: {
    page: { type: 'string', enum: [...PAGES] },
    style: { type: 'string', enum: [...LAYERS] },
    accent: { type: 'string', enum: ['neutral', 'brand'] },
    scene: {
      type: 'object',
      additionalProperties: false,
      required: ['preset', 'intensity', 'grain', 'speed', 'color'],
      properties: {
        preset: { type: 'string', enum: [...PRESETS] },
        intensity: { type: 'number' },
        grain: { type: 'number' },
        speed: { type: 'number' },
        color: { type: ['string', 'null'], description: 'Own scene color as #rrggbb, or null to follow the accent' },
      },
    },
  },
};

/** JSON schema for Claude's answer (structured outputs). */
export const TEMPLATE_DESIGN_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'description', 'fonts', 'pages', 'base', 'headings', 'cards', 'lineWeight', 'transition', 'title', 'section', 'body', 'closing'],
  properties: {
    name: { type: 'string', description: 'Short template name, 1–3 words' },
    description: { type: 'string', description: 'One line on the look, under 120 characters' },
    fonts: {
      type: 'object',
      additionalProperties: false,
      required: ['display', 'body'],
      properties: {
        display: { type: 'string', enum: FONTS.map((f) => f.id) },
        body: { type: 'string', enum: FONTS.map((f) => f.id) },
      },
    },
    pages: {
      type: 'object',
      additionalProperties: false,
      required: ['dark', 'light'],
      properties: { dark: { type: 'string', description: '#rrggbb, dark page' }, light: { type: 'string', description: '#rrggbb, light page' } },
    },
    base: { type: 'string', enum: ['dark', 'light'] },
    headings: {
      type: 'object',
      additionalProperties: false,
      required: ['weight', 'upper'],
      properties: { weight: { type: 'integer', description: '200–800' }, upper: { type: 'boolean' } },
    },
    cards: {
      type: 'object',
      additionalProperties: false,
      required: ['fill', 'border', 'radius', 'shadow'],
      properties: {
        fill: { type: 'string', enum: ['none', 'soft', 'solid'] },
        border: { type: 'string', enum: ['none', 'line', 'accent'] },
        radius: { type: 'number', description: '0 (square) to 3 (round), % of slide width' },
        shadow: { type: 'boolean' },
      },
    },
    lineWeight: { type: 'number', description: 'Line art stroke weight, 0.5–3 (1 = normal)' },
    transition: {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'duration'],
      properties: { kind: { type: 'string', enum: [...TRANSITIONS] }, duration: { type: 'number', description: 'Seconds, 0.2–1.5' } },
    },
    title: LOOK_SCHEMA,
    section: LOOK_SCHEMA,
    body: { type: 'array', items: LOOK_SCHEMA, description: '1–4 looks, used in turn by the content slides' },
    closing: LOOK_SCHEMA,
  },
};

/** What Claude is told about the choices (the system prompt of POST /ai/template-design). */
export const TEMPLATE_DESIGN_RULES = `You design the look of pitch-deck templates for COdesign, a digital agency. You answer with a design as JSON
(the schema is enforced). You choose only from what the deck system offers:
- fonts: ids from the font library (${FONTS.map((f) => `${f.id} = ${f.label} (${f.group})`).join(', ')}). Pair a heading (display) font
  with a quiet text (body) font; the same font for both is fine for a minimal look.
- pages: one dark and one light page color (#rrggbb). Dark pages need luminance well under 0.2, light pages well over 0.8.
  Every slide is dark, light or the client's brand color; text color follows automatically. "base" = the page of
  ordinary slides that follow the deck.
- style per slide: regular (flat page), premium (soft light and texture), immersive (a live animated background scene).
  Scenes: aurora (soft northern lights), silk (flowing cloth), mesh (gradient mesh), drift (long-exposure hills), halo
  (glowing ring). intensity 0–1 (how strongly the scene shows), grain 0–1 (film grain), speed 0–2. A scene color
  (#rrggbb) or null to use the accent. Scenes only show on premium / immersive slides.
- accent: neutral (white / charcoal highlights) or brand (the client's color: decks keep each client's own brand).
- headings: weight 200–800, upper = capital letters.
- cards: fill none / soft (a faint tint) / solid (the page lifted a step), border none / line / accent, radius 0–3, shadow.
- transition between slides: cut, fade, push, zoom; 0.2–1.5 s.
- Slide types: title (the cover), section (section breaks), body (content: give a rhythm of 1–4 looks that alternate,
  e.g. light, light, dark), closing (thank-you / contact).
Make it coherent and professional: decks are read on a big screen, so keep contrast high and motion calm. Use
immersive scenes sparingly (title, sections, closing), never on every body slide unless asked. Follow the person's
description closely (colors, mood, references to a brand or style). Write the name and description in plain English.`;

const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
const fontId = (v: unknown, d: string) => (FONTS.some((f) => f.id === v) ? String(v) : d);

function cleanLook(raw: unknown, d: TypeLook): TypeLook {
  const r = (raw ?? {}) as Partial<TypeLook>;
  const s = (r.scene ?? {}) as Partial<TypeLook['scene']>;
  return {
    page: pick(r.page, PAGES, d.page),
    style: pick(r.style, LAYERS, d.style),
    accent: pick(r.accent, ['neutral', 'brand'] as const, d.accent),
    scene: {
      preset: pick(s.preset, PRESETS, d.scene.preset),
      intensity: clamp(s.intensity, 0, 1, d.scene.intensity),
      grain: clamp(s.grain, 0, 1, d.scene.grain),
      speed: clamp(s.speed, 0, 2, d.scene.speed),
      color: typeof s.color === 'string' && HEX.test(s.color) ? s.color.toLowerCase() : null,
    },
  };
}

const LOOK_DEFAULT: TypeLook = { page: 'dark', style: 'regular', accent: 'neutral', scene: { preset: 'aurora', intensity: 0.6, grain: 0.3, speed: 1, color: null } };

/** Check and clamp a design from Claude (or anyone): unknown values fall back to safe ones. */
export function cleanTemplateDesign(raw: unknown): TemplateDesign {
  const r = (raw ?? {}) as Partial<TemplateDesign>;
  const body = (Array.isArray(r.body) ? r.body : []).slice(0, 4).map((b) => cleanLook(b, LOOK_DEFAULT));
  return {
    name: String(r.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'AI template',
    description: String(r.description ?? '').replace(/\s+/g, ' ').trim().slice(0, 200),
    fonts: { display: fontId(r.fonts?.display, 'poppins'), body: fontId(r.fonts?.body, 'inter-tight') },
    pages: {
      dark: HEX.test(r.pages?.dark ?? '') ? r.pages!.dark.toLowerCase() : '#0b0c0e',
      light: HEX.test(r.pages?.light ?? '') ? r.pages!.light.toLowerCase() : '#f4f3f1',
    },
    base: pick(r.base, ['dark', 'light'] as const, 'dark'),
    headings: { weight: Math.round(clamp(r.headings?.weight, 200, 800, 500) / 100) * 100, upper: !!r.headings?.upper },
    cards: {
      fill: pick(r.cards?.fill, ['none', 'soft', 'solid'] as const, 'soft'),
      border: pick(r.cards?.border, ['none', 'line', 'accent'] as const, 'line'),
      radius: clamp(r.cards?.radius, 0, 3, 1),
      shadow: !!r.cards?.shadow,
    },
    lineWeight: clamp(r.lineWeight, 0.5, 3, 1),
    transition: { kind: pick(r.transition?.kind, TRANSITIONS, 'fade'), duration: clamp(r.transition?.duration, 0.2, 1.5, 0.6) },
    title: cleanLook(r.title, LOOK_DEFAULT),
    section: cleanLook(r.section, LOOK_DEFAULT),
    body: body.length ? body : [cleanLook(null, LOOK_DEFAULT)],
    closing: cleanLook(r.closing, LOOK_DEFAULT),
  };
}

function cardStyle(d: TemplateDesign, page: 'dark' | 'light' | 'brand'): CardStyle {
  const dark = page !== 'light';
  const bg =
    d.cards.fill === 'none' ? 'none' : d.cards.fill === 'soft' ? (dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.035)') : dark ? '#ffffff12' : '#ffffff';
  // 'line' = the template's own hairline (CardStyle's border 'line' would draw it in the accent).
  return { bg, ...(d.cards.border !== 'line' ? { border: d.cards.border } : {}), radius: d.cards.radius, shadow: d.cards.shadow };
}

function lookSlide(s: Slide, look: TypeLook, d: TemplateDesign): Slide {
  const page = look.page;
  const surface = page === 'brand' ? 'brand' : 'custom';
  const next: Slide = {
    ...s,
    style: look.style,
    surface,
    accent: look.accent,
    scene: {
      ...DEFAULT_SCENE,
      ...s.scene,
      preset: look.scene.preset as ScenePreset,
      intensity: look.scene.intensity,
      grain: look.scene.grain,
      speed: look.scene.speed,
    },
    cards: cardStyle(d, page),
  };
  if (surface === 'custom') next.surfaceColor = page === 'dark' ? d.pages.dark : d.pages.light;
  else delete next.surfaceColor;
  if (look.scene.color) next.scene.color = look.scene.color;
  else delete next.scene.color;
  delete next.scene.custom;
  delete next.transition;
  return next;
}

/** Headings of the template's own texts (not free elements): weight and capitals. */
function styleHeadings(s: Slide, d: TemplateDesign): Slide {
  const content = structuredClone(s.content);
  walkElements(content as ContentNode, (el, path) => {
    if (el.kind !== 'text' || path.startsWith('_free')) return;
    const t = el as TextElement;
    if (t.role !== 'title') return;
    t.style = { ...t.style, weight: d.headings.weight, upper: d.headings.upper || undefined };
    if (!t.style.upper) delete t.style.upper;
  });
  return { ...s, content };
}

/**
 * Put a design on a deck: fonts, transition, line weight, and each slide's look by its type (body slides in the
 * design's rhythm). Words, pictures and the client's brand colors stay. A skin is taken off (the design has its own
 * page colors).
 */
export function applyTemplateDesign(deck: Deck, raw: TemplateDesign): Deck {
  const d = cleanTemplateDesign(raw);
  const layers = [...new Set<StyleLayer>(['regular', ...[d.title, d.section, d.closing, ...d.body].map((l) => l.style)])];
  let n = 0;
  const slides = deck.slides.map((s) => {
    if (s.fixed) return s; // drawn to exact places: its colors belong together
    const type: SlideType = slideType(s);
    const look = type === 'body' ? d.body[n++ % d.body.length] : d[type];
    return styleHeadings(lookSlide(s, look, d), d);
  });
  const { skin: _skin, ...theme } = deck.theme;
  return {
    ...deck,
    theme: {
      ...theme,
      base: d.base,
      layers,
      defaultLayer: d.body[0].style,
      fonts: { display: d.fonts.display, body: d.fonts.body },
      transition: { ...(deck.theme.transition ?? { continuous: false }), kind: d.transition.kind, duration: d.transition.duration } as Deck['theme']['transition'],
      artColors: { ...deck.theme.artColors, weight: d.lineWeight },
    },
    slides,
    ...(deck.template ? { template: { ...deck.template, description: d.description || deck.template.description } } : {}),
  };
}

/** A line on a deck's look now, for Claude to change rather than start over (Restyle with AI). */
export function describeLook(deck: Deck): string {
  const font = (id?: string) => FONTS.find((f) => f.id === id)?.label ?? id ?? 'default';
  const t = deck.theme;
  const byType = (type: SlideType) =>
    deck.slides
      .filter((s) => !s.hidden && slideType(s) === type)
      .slice(0, 3)
      .map((s) => `${s.surface === 'custom' ? s.surfaceColor : s.surface === 'deck' ? t.base : s.surface}/${s.style === 'auto' ? t.defaultLayer : s.style}${s.style !== 'regular' ? ` ${s.scene.preset}` : ''}`)
      .join(', ');
  return [
    `fonts ${font(t.fonts?.display)} / ${font(t.fonts?.body)}`,
    `base pages ${t.base}`,
    t.skin && `skin ${t.skin}`,
    `brand ${t.brand.primary}`,
    `transition ${t.transition?.kind ?? 'fade'}`,
    `title: ${byType('title') || '-'}`,
    `section breaks: ${byType('section') || '-'}`,
    `body: ${byType('body') || '-'}`,
    `closing: ${byType('closing') || '-'}`,
  ]
    .filter(Boolean)
    .join('; ');
}
