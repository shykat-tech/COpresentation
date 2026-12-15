/**
 * Deck schema shared by the web app, the API and (later) the MCP server.
 *
 * A deck is a list of slides. Each slide is one "block" (cover, brief, references…)
 * whose `content` is a JSON tree. Every leaf that a user can click and edit is an
 * Element ({ kind: 'text' | 'image' | 'button' | 'icon' | 'lineart' }). Editors and
 * the AI address elements by their path inside `content`, e.g. "cards.1.title".
 */

export type ThemeBase = 'dark' | 'light';
export type StyleLayer = 'regular' | 'premium' | 'immersive';
export type SlideStyle = 'auto' | StyleLayer;
/** Page background: follow the deck default, force dark/light, the client brand color, or any color. */
export type SurfaceMode = 'deck' | 'dark' | 'light' | 'brand' | 'custom';
/** Accent used for highlights, glows and line art. */
export type AccentMode = 'neutral' | 'brand';
export type ScenePreset = 'aurora' | 'silk' | 'mesh' | 'drift' | 'halo';

export interface SceneSettings {
  preset: ScenePreset;
  /** Film grain overlay, 0–1. */
  grain: number;
  /** Turbulence / distortion of the scene, 0–1. */
  noise: number;
  /** Motion speed multiplier, 0–2 (0 = still). */
  speed: number;
  /** How strongly scene colors show over the page color, 0–1. */
  intensity: number;
  /** How much the scene reacts to the pointer, 0–1 (0 = not at all). */
  mouse: number;
}

export const DEFAULT_SCENE: SceneSettings = {
  preset: 'aurora',
  grain: 0.3,
  noise: 0.4,
  speed: 1,
  intensity: 0.6,
  mouse: 0.5,
};

/** How one slide gives way to the next when presenting. */
export type TransitionKind = 'cut' | 'fade' | 'push' | 'zoom' | 'dissolve' | 'liquid' | 'pixels' | 'sort';

export interface DeckTransition {
  kind: TransitionKind;
  /** Seconds. */
  duration: number;
  /** Present with one background that keeps running and blends from scene to scene. */
  continuous: boolean;
}

export const DEFAULT_TRANSITION: DeckTransition = { kind: 'fade', duration: 0.8, continuous: true };

export type Relationship = 'new' | 'existing' | 'retainer';
export type IntroMode = 'long' | 'short' | 'custom' | 'off';
export type ClienteleMode = 'both' | 'local' | 'international' | 'off';
export type AwardsMode = 'full' | 'minimal' | 'off';
export type ServiceLine = 'tech' | 'design';

// ---------- Elements (editable leaves) ----------

export type TextRole = 'eyebrow' | 'title' | 'subtitle' | 'body' | 'label' | 'quote' | 'stat';

/** Per-element text overrides. Anything left undefined follows the slide design. */
export interface TextStyle {
  /** Size multiplier on the design size, e.g. 1.2 = 120%. */
  scale?: number;
  color?: string;
  weight?: number;
  italic?: boolean;
  upper?: boolean;
  font?: 'display' | 'body';
  align?: 'left' | 'center' | 'right';
  /** true = always gradient, false = never, undefined = follow the style layer. */
  gradient?: boolean;
}

/**
 * Free placement on top of the block layout (Canva-style move / resize / rotate).
 * Undefined fields follow the template. Offsets and widths are % of the slide, so they scale with it;
 * on narrow screens where the layout reflows the box is ignored.
 */
export interface ElementBox {
  /** Offset from the template position, % of slide width. */
  x?: number;
  /** Offset from the template position, % of slide height. */
  y?: number;
  /** Width, % of slide width (text, images, line art). */
  w?: number;
  /** Size multiplier (icons, buttons). */
  scale?: number;
  /** Degrees, clockwise. */
  rotate?: number;
  /** Layer order among neighbours; higher is in front. */
  z?: number;
  /** 0–1. */
  opacity?: number;
}

interface BaseElement {
  box?: ElementBox;
}

export interface TextElement extends BaseElement {
  kind: 'text';
  role: TextRole;
  /** Plain text; what AI, search and the builder read and write. */
  value: string;
  /**
   * Inline formatting of part of the text, as limited HTML (b, i, u, s, mark, br, span with color /
   * background-color). Only used while its text still equals `value`, so any edit that rewrites
   * `value` alone (AI, builder) quietly drops stale formatting.
   */
  rich?: string;
  style?: TextStyle;
}

export type MockupFrame = 'browser' | 'laptop' | 'phone' | 'none';

/**
 * Crop inside the image's frame (the frame keeps the size the layout gives it): the picture fills
 * the frame, zoomed by `zoom` (≥ 1) around the focus point x / y (0–1 of the picture; 0.5 = center).
 */
export interface ImageCrop {
  x: number;
  y: number;
  zoom: number;
}

export interface ImageElement extends BaseElement {
  kind: 'image';
  /** Empty string = render a generated placeholder preview. */
  src: string;
  alt: string;
  frame: MockupFrame;
  href?: string;
  /** Unset = the layout's default fit. */
  crop?: ImageCrop;
}

export interface ButtonElement extends BaseElement {
  kind: 'button';
  label: string;
  href: string;
}

export interface IconElement extends BaseElement {
  kind: 'icon';
  name: IconName;
  /** Uploaded logo or icon image; replaces the built-in icon when set. */
  src?: string;
}

export interface LineArtElement extends BaseElement {
  kind: 'lineart';
  name: LineArtName;
}

export type DeckElement = TextElement | ImageElement | ButtonElement | IconElement | LineArtElement;

export const ICON_NAMES = [
  'clock',
  'zap',
  'trophy',
  'smartphone',
  'shield',
  'layers',
  'code',
  'database',
  'shopping-cart',
  'globe',
  'sparkles',
  'gauge',
  'layout',
  'pen-tool',
  'search',
  'users',
] as const;
export type IconName = (typeof ICON_NAMES)[number];

export const LINEART_NAMES = ['speed', 'mobile', 'security', 'cms', 'growth', 'commerce', 'globe', 'layers'] as const;
export type LineArtName = (typeof LINEART_NAMES)[number];

// ---------- Blocks ----------

export type BlockType =
  | 'cover'
  | 'brandHero'
  | 'contents'
  | 'divider'
  | 'about'
  | 'clientele'
  | 'services'
  | 'awards'
  | 'caseStudy'
  | 'caseGallery'
  | 'brief'
  | 'tone'
  | 'whatWeBuild'
  | 'features'
  | 'feature'
  | 'references'
  | 'sitemap'
  | 'workflow'
  | 'techStack'
  | 'budget'
  | 'terms'
  | 'contact';

/** Content is block specific; leaves are DeckElements. */
export type Content = { [key: string]: ContentNode };
export type ContentNode = DeckElement | Content | ContentNode[] | string | number | boolean | null;

export interface Slide {
  id: string;
  block: BlockType;
  /** Which service line this slide belongs to; used by the Tech / Design toggles. */
  service?: ServiceLine | 'core';
  /** Name shown in the slide rail. */
  label: string;
  hidden?: boolean;
  style: SlideStyle;
  surface: SurfaceMode;
  /** Used when surface === 'custom'. */
  surfaceColor?: string;
  accent: AccentMode;
  scene: SceneSettings;
  /** Transition into this slide; unset = the deck's transition. */
  transition?: TransitionKind;
  /** Template choices for blocks that offer them (awards, clientele, references…). */
  layout?: SlideLayout;
  /** Set on slides made from a work in the works library (switching the work off removes them). */
  workId?: string;
  content: Content;
}

export interface SlideLayout {
  /** Block-specific template, e.g. awards: grid | pair | spotlight | list. Unknown values fall back to the default. */
  variant?: string;
  /** Show card / tile borders (default true). */
  borders?: boolean;
  /** Show the slide's line art (default true). */
  art?: boolean;
  /** References slide: frame, columns and which details show (see refDisplay). */
  refs?: Partial<RefDisplay>;
}

/** How the references slide shows its pictures. 'auto' keeps each picture's own frame. */
export type RefFrame = 'auto' | 'browser' | 'laptop' | 'none';

export interface RefDisplay {
  frame: RefFrame;
  /** Grid columns; 0 = as many as there are references, up to 3. */
  columns: 0 | 2 | 3 | 4;
  /** Site name and type under each reference. */
  site: boolean;
  /** "Why we like it" text. */
  why: boolean;
  /** "See it on the page" (full-page view with the section highlighted). */
  viewer: boolean;
  /** Link to the live site (to the section where the browser supports it). */
  live: boolean;
}

export interface DeckTheme {
  /** Default page theme for slides whose surface is 'deck'. */
  base: ThemeBase;
  /** Enabled visual layers. Regular is always available. */
  layers: StyleLayer[];
  /** Layer used by ordinary content slides when slide.style === 'auto'. */
  defaultLayer: StyleLayer;
  brand: {
    primary: string;
    secondary?: string;
  };
  /** Slide transitions when presenting (missing on old decks: DEFAULT_TRANSITION). */
  transition?: DeckTransition;
}

export interface DeckSettings {
  relationship: Relationship;
  intro: IntroMode;
  clientele: ClienteleMode;
  awards: AwardsMode;
  services: ServiceLine[];
}

export interface DeckClient {
  name: string;
  industry: string;
  website?: string;
  /** Client logo URL (uploaded to storage); shown on the cover and the dashboard card. */
  logo?: string;
}

export interface Deck {
  id: string;
  title: string;
  client: DeckClient;
  createdBy: string;
  /** Signed-in person (profiles.id); set by the API, absent for older entries and local mode. */
  createdById?: string;
  createdVia: 'web' | 'mcp';
  updatedAt: string;
  theme: DeckTheme;
  settings: DeckSettings;
  slides: Slide[];
  /** Client research from the deck builder; used as context for later AI edits. */
  research?: import('./builder').ClientResearch;
  /** The client's brief and the PM's notes the deck was generated from. */
  brief?: string;
}

// ---------- Reference repo (used by the references block) ----------

export type RefTier = 'primary' | 'secondary' | 'tertiary';

/** A rectangle in screenshot pixels (full-page shot, 1440px wide viewport). */
export interface SectionBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A block found on the page while screenshotting; the user can pick another one. */
export interface PageSection {
  box: SectionBox;
  tag: string;
  heading: string;
  text: string;
}

export type ShotStatus = 'pending' | 'ready' | 'failed';

export interface ReferenceItem {
  id: string;
  url: string;
  siteName: string;
  /** Website type, e.g. real estate, e-commerce, portfolio. */
  siteType: string;
  /** Section that makes it valuable: hero, about, product listing… */
  section: string;
  service: ServiceLine;
  /** Client industry it suits, used to filter when picking references for a deck. */
  industry: string;
  addedBy: string;
  /** Signed-in person (profiles.id); set by the API, absent for older entries and local mode. */
  addedById?: string;
  /** 1–5. */
  rating?: number;
  notes: string;
  shotStatus: ShotStatus;
  shotError?: string;
  /** Full-page screenshot. */
  screenshotUrl?: string;
  /** Cropped image of the valuable section: this is what deck slides show. */
  sectionUrl?: string;
  sectionBox?: SectionBox;
  pageSize?: { width: number; height: number };
  sections?: PageSection[];
  /** True when the current section box came from the AI / auto pick rather than a person. */
  autoPicked?: boolean;
  /** True when someone uploaded their own picture instead of the screenshot crop. */
  customImage?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NewReferenceInput {
  url: string;
  siteName?: string;
  siteType?: string;
  section?: string;
  service?: ServiceLine;
  industry?: string;
  rating?: number;
  notes?: string;
}

export type ReferencePatch = Partial<
  Pick<ReferenceItem, 'siteName' | 'siteType' | 'section' | 'service' | 'industry' | 'rating' | 'notes'>
>;

// ---------- Activity feed ----------

export type ActivityVerb = 'deck.created' | 'deck.updated' | 'deck.imported' | 'deck.deleted' | 'reference.added';

export interface ActivityItem {
  id: number;
  actor: string;
  /** Signed-in person (profiles.id); set by the API, absent for older entries and local mode. */
  actorId?: string;
  verb: ActivityVerb;
  targetType: 'deck' | 'reference';
  targetId: string;
  meta: { title?: string; client?: string; via?: 'web' | 'mcp'; siteName?: string; from?: 'builder' | 'duplicate' };
  createdAt: string;
}

// ---------- Version history ----------

/** A saved snapshot of a deck. Automatic ones are taken while editing; named ones by a PM ("Sent to client"). */
export interface DeckVersion {
  id: string;
  deckId: string;
  /** Empty for automatic snapshots. */
  name: string;
  auto: boolean;
  createdBy: string;
  /** Signed-in person (profiles.id); set by the API, absent for older entries and local mode. */
  createdById?: string;
  createdAt: string;
  /** Number of slides in the snapshot, for the list. */
  slides: number;
}

/** One deck in the dashboard list: its details plus what the card needs to show its cover slide. */
export type DeckSummary = Pick<Deck, 'id' | 'title' | 'client' | 'createdBy' | 'createdById' | 'createdVia' | 'updatedAt'> & {
  theme?: Deck['theme'];
  settings?: Deck['settings'];
  /** The first slide shown when presenting. */
  cover?: Slide;
  /** Slides shown when presenting. */
  slideCount?: number;
};
