/**
 * Deck schema shared by the web app, the API and (later) the MCP server.
 *
 * A deck is a list of slides. Each slide is one "block" (cover, brief, references…)
 * whose `content` is a JSON tree. Every leaf that a user can click and edit is an
 * Element ({ kind: 'text' | 'image' | 'button' | 'icon' | 'lineart' }). Editors and
 * the AI address elements by their path inside `content`, e.g. "cards.1.title".
 */

import type { DeviceScene } from './mockups';

export type ThemeBase = 'dark' | 'light';
export type StyleLayer = 'regular' | 'premium' | 'immersive';
export type SlideStyle = 'auto' | StyleLayer;
/** Page background: follow the deck default, force dark/light, the client brand color, or any color. */
export type SurfaceMode = 'deck' | 'dark' | 'light' | 'brand' | 'custom';
/** Accent used for highlights, glows and line art. */
export type AccentMode = 'neutral' | 'brand';
/** The built-in background scenes: the one list the picker, the checks and Claude all use. */
export const SCENE_NAMES = ['aurora', 'silk', 'mesh', 'drift', 'halo', 'horizon', 'reeded', 'threads', 'tide', 'blocks', 'pulse'] as const;
export type SceneName = (typeof SCENE_NAMES)[number];
/** The scenes in words, for Claude. */
export const SCENE_GUIDE = `aurora (soft northern lights), silk (flowing cloth), mesh (gradient mesh), drift (long-exposure hills), halo (glowing
  ring), horizon (the edge of a planet at sunrise), reeded (colored light behind ribbed glass; modern, premium), threads (fine flowing lines), tide (moonlit open
  sea), blocks (columns rising and falling like a city from above; architecture, real estate, systems), pulse (a field of points with ripples of light; data, technology)`;
/** 'custom' = the PM's own HTML scene from `deck.theme.scenes`, picked by `SceneSettings.custom`. */
export type ScenePreset = SceneName | 'custom';

/**
 * A background scene a PM uploaded as HTML (e.g. their own shader). Stored on the deck, so the
 * client download and version history carry it; it runs in a sandboxed iframe (scripts only,
 * opaque origin) and gets the slide's colors and slider values from the page.
 */
export interface CustomScene {
  id: string;
  name: string;
  html: string;
}

/** Largest custom scene HTML accepted, in characters. */
export const CUSTOM_SCENE_MAX = 512 * 1024;

export interface SceneSettings {
  preset: ScenePreset;
  /** Id of the deck's custom scene (`deck.theme.scenes`) when preset === 'custom'. */
  custom?: string;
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
  /** Where the scene sits: offset of its center, fraction of the slide (x right, y down, -0.5…0.5). Unset = 0. */
  x?: number;
  y?: number;
  /** Size of the scene, 0.3–3 (1 = as designed). */
  zoom?: number;
  /** Scene color (hex); unset = from the slide's accent (neutral or client brand). */
  color?: string;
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
export type TransitionKind = 'cut' | 'fade' | 'push' | 'zoom';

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
/** The two teams. Shown as "Tech" and "Creative"; the stored value for Creative is still 'design'. */
export type ServiceLine = 'tech' | 'design';

// ---------- Elements (editable leaves) ----------

export type TextRole = 'eyebrow' | 'title' | 'subtitle' | 'body' | 'label' | 'quote' | 'stat';

/** Per-element text overrides. Anything left undefined follows the slide design. */
export interface TextStyle {
  /** Size multiplier on the design size, e.g. 1.2 = 120%. */
  scale?: number;
  /** Own design size, in % of the slide's width (1.25 = 24px on a 1920 page); unset = the text role's size. */
  size?: number;
  /** Letter width in %, for fonts with a width axis (Archivo: 62–125). */
  stretch?: number;
  color?: string;
  weight?: number;
  italic?: boolean;
  upper?: boolean;
  /** 'display' / 'body' = the deck's heading / text font; otherwise a font id from FONTS (fonts.ts). */
  font?: string;
  align?: 'left' | 'center' | 'right';
  /** true = always gradient, false = never, undefined = follow the style layer. */
  gradient?: boolean;
  /** Letter spacing in em (e.g. -0.02 … 0.3). */
  tracking?: number;
  /** Line height (e.g. 0.9 … 2). */
  leading?: number;
  /** Longest line, in characters (e.g. 20 … 90). */
  measure?: number;
  /** Text effects (edit bar "Effects"). */
  shadow?: TextShadow;
  /** Shadow / glow color; unset = black for shadows, the text color for glows. */
  shadowColor?: string;
  /** Outline width in em (0.005–0.08). */
  outline?: number;
  /** Outline color; unset = the text color. */
  outlineColor?: string;
  /** Only the outline shows (needs `outline`). */
  hollow?: boolean;
  /** A rounded box behind the text, in this color. */
  highlight?: string;
}

export type TextShadow = 'soft' | 'lift' | 'hard' | 'glow' | 'neon';
export const TEXT_SHADOWS: { id: TextShadow; label: string }[] = [
  { id: 'soft', label: 'Soft' },
  { id: 'lift', label: 'Lift' },
  { id: 'hard', label: 'Hard' },
  { id: 'glow', label: 'Glow' },
  { id: 'neon', label: 'Neon' },
];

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
  /** Height, % of slide height (shapes). */
  h?: number;
  /** Size multiplier (icons, buttons). */
  scale?: number;
  /** Degrees, clockwise. */
  rotate?: number;
  /** Layer order among neighbours; higher is in front. */
  z?: number;
  /** 0–1. */
  opacity?: number;
}

/** How an element comes in while presenting. */
export type AnimKind = 'fade' | 'rise' | 'drop' | 'zoom' | 'left' | 'right' | 'blur';
export const ANIM_KINDS: AnimKind[] = ['fade', 'rise', 'drop', 'zoom', 'left', 'right', 'blur'];

export interface ElementAnim {
  kind: AnimKind;
  /** 0 / unset = with the slide; n = appears on the n-th click (step) on this slide. */
  step?: number;
  /** Seconds after the slide (or its click) before it starts. */
  delay?: number;
  /** Seconds the animation takes (default 0.7). */
  duration?: number;
}

/**
 * Lock: 'pm' stops accidental moves and edits (anyone who can edit can unlock);
 * 'admin' is a brand lock only admins can change (the API keeps it as stored for everyone else).
 */
export type ElementLock = 'pm' | 'admin';

interface BaseElement {
  box?: ElementBox;
  /** Switched off: not shown (the editor shows a faint ghost so it can be switched back on). */
  hidden?: boolean;
  /** Only on wide slides (desktop) or only on narrow ones (phone); unset = both. */
  show?: 'desktop' | 'phone';
  /** Clicking it while presenting opens this: a web address, or `#slide:<id>` for another slide. */
  link?: string;
  anim?: ElementAnim;
  lock?: ElementLock;
  /** Elements with the same group id are selected, moved and styled together (Ctrl+G). */
  group?: string;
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

/** Device frame around a picture; 'scene:<id>' = a photo scene from DEVICE_SCENES (mockups.ts). */
export type MockupFrame = 'browser' | 'laptop' | 'phone' | 'none' | `scene:${string}`;

/**
 * Crop inside the image's frame (the frame keeps the size the layout gives it): the picture fills
 * the frame, zoomed by `zoom` (≥ 1) around the focus point x / y (0–1 of the picture; 0.5 = center).
 */
export interface ImageCrop {
  x: number;
  y: number;
  zoom: number;
}

/** A QR code drawn as a picture (Insert → QR code); the picture is regenerated when these change. */
export interface QrCode {
  url: string;
  /** Dots; default near-black. */
  fg?: string;
  /** Background; 'transparent' = none; default white. */
  bg?: string;
}

export interface ImageElement extends BaseElement {
  kind: 'image';
  /** Set on QR codes: the link and colors the picture was drawn from. */
  qr?: QrCode;
  /** Empty string = render a generated placeholder preview. */
  src: string;
  alt: string;
  frame: MockupFrame;
  href?: string;
  /** Unset = the layout's default fit. */
  crop?: ImageCrop;
  /** Look adjustments (plain CSS filters and overlay, so exports match). */
  fx?: ImageFx;
  /**
   * A copy of the mockup from the library that `frame` ('scene:<id>') points at, so the deck carries everything it
   * needs (client download, other decks, a mockup later deleted from the library). Ignored when `frame` is something else.
   */
  mockup?: DeviceScene;
  /**
   * Pictures for a photo mockup's further screens (`DeviceScene.more`), in order: screens[0] shows on the second
   * screen, and so on. `src` stays the first screen's picture. A screen without one repeats `src`.
   */
  screens?: ScreenPicture[];
  /**
   * Mirrored left–right / upside down. A plain picture flips itself; in a photo mockup the device photo flips and the
   * picture on its screen stays readable.
   */
  flipX?: boolean;
  flipY?: boolean;
  /** How a photo mockup sits on the slide (edge fade, crop, zoom, photo brightness). Only for 'scene:' frames. */
  mockupLook?: MockupLook;
  /**
   * Linked to a logo in the logo library: a copy of its light / dark versions (the slide shows the one for its tone).
   * The API refreshes it from the library when it serves the deck. Another picture put in its place drops the link.
   */
  logo?: import('./logos').LogoLink;
}

/** The picture on one more screen of a photo mockup. */
export interface ScreenPicture {
  src: string;
  alt?: string;
}

/** How a photo mockup sits on the slide. Plain CSS (mask, sizes, filter), so exports match. */
export interface MockupLook {
  /** Fade into the slide, 0–0.5: the share of the frame (per side) that fades out. */
  fade?: number;
  /** Where it fades: left and right, all four edges, or a soft oval. Default 'sides'. */
  fadeShape?: 'sides' | 'edges' | 'round';
  /** Frame width / height; unset = the photo's own shape. A different shape crops the photo (it covers the frame). */
  ratio?: number;
  /** Zoom into the photo, 1–3. */
  zoom?: number;
  /** What stays in view when cropped or zoomed, 0–1 (0.5 = middle). */
  x?: number;
  y?: number;
  /** Brightness of the photo around the screen, 0.3–1.3 (the screen keeps its own). */
  photo?: number;
}

export interface ImageFx {
  /** 0–1. */
  gray?: number;
  /** 0.4–1.6 (1 = as is). */
  bright?: number;
  /** 0.5–1.6 (1 = as is). */
  contrast?: number;
  /** Blur, % of slide width (0–2). */
  blur?: number;
  /** Color laid over the picture. */
  tint?: string;
  /** 0–1. */
  tintAlpha?: number;
  /** Corner radius, % of slide width (0–6). */
  radius?: number;
  shadow?: boolean;
}

export interface ButtonElement extends BaseElement {
  kind: 'button';
  label: string;
  href: string;
}

export type ShapeKind =
  | 'rect'
  | 'circle'
  | 'pill'
  | 'line'
  | 'arch'
  | 'leaf'
  | 'blob'
  | 'triangle'
  | 'rtriangle'
  | 'diamond'
  | 'pentagon'
  | 'hexagon'
  | 'octagon'
  | 'star'
  | 'burst'
  | 'arrow'
  | 'chevron'
  | 'plus'
  | 'parallelogram'
  | 'bubble';
export const SHAPE_KINDS: ShapeKind[] = [
  'rect',
  'circle',
  'pill',
  'line',
  'arch',
  'leaf',
  'blob',
  'triangle',
  'rtriangle',
  'diamond',
  'pentagon',
  'hexagon',
  'octagon',
  'star',
  'burst',
  'arrow',
  'chevron',
  'plus',
  'parallelogram',
  'bubble',
];

/** Polygon shapes: corner points in % of the shape's box (x y, clockwise). The others are rounded boxes (CSS). */
export const SHAPE_POINTS: Partial<Record<ShapeKind, [number, number][]>> = {
  triangle: [[50, 0], [100, 100], [0, 100]],
  rtriangle: [[0, 0], [100, 100], [0, 100]],
  diamond: [[50, 0], [100, 50], [50, 100], [0, 50]],
  pentagon: [[50, 0], [100, 38], [81, 100], [19, 100], [0, 38]],
  hexagon: [[25, 0], [75, 0], [100, 50], [75, 100], [25, 100], [0, 50]],
  octagon: [[30, 0], [70, 0], [100, 30], [100, 70], [70, 100], [30, 100], [0, 70], [0, 30]],
  star: [[50, 0], [61, 35], [98, 35], [68, 57], [79, 91], [50, 70], [21, 91], [32, 57], [2, 35], [39, 35]],
  burst: Array.from({ length: 24 }, (_, i) => {
    const a = (i * Math.PI) / 12 - Math.PI / 2;
    const r = i % 2 ? 38 : 50;
    return [Math.round((50 + r * Math.cos(a)) * 10) / 10, Math.round((50 + r * Math.sin(a)) * 10) / 10];
  }),
  arrow: [[0, 30], [60, 30], [60, 0], [100, 50], [60, 100], [60, 70], [0, 70]],
  chevron: [[0, 0], [72, 0], [100, 50], [72, 100], [0, 100], [28, 50]],
  plus: [[34, 0], [66, 0], [66, 34], [100, 34], [100, 66], [66, 66], [66, 100], [34, 100], [34, 66], [0, 66], [0, 34], [34, 34]],
  parallelogram: [[25, 0], [100, 0], [75, 100], [0, 100]],
  bubble: [[0, 0], [100, 0], [100, 76], [42, 76], [20, 100], [24, 76], [0, 76]],
};

/** A plain shape placed freely on a slide (Insert → Shape). Size comes from its box (w, h). */
export interface ShapeElement extends BaseElement {
  kind: 'shape';
  shape: ShapeKind;
  /** Fill color; '' = none. 'accent' / 'fg' follow the slide's colors. */
  fill: string;
  stroke?: string;
  /** Outline width, px at 1280 wide (0–12). */
  strokeW?: number;
  /** Corner radius for rect, % of slide width. */
  radius?: number;
  /** Text typed inside the shape (double-click it); centered, edited with the text controls. */
  text?: TextElement;
  /** A picture clipped to the shape (drop a picture on it). Fills the shape (cover), crop like an image. */
  image?: { src: string; alt?: string; crop?: ImageCrop };
}

export interface IconElement extends BaseElement {
  kind: 'icon';
  name: IconName;
  /** Uploaded logo or icon image; replaces the built-in icon when set. */
  src?: string;
}

export interface LineArtElement extends BaseElement {
  kind: 'lineart';
  /** A built-in drawing (components/deck/LineArt.tsx). Ignored while `art` is set. */
  name: LineArtName;
  /** The PM's own drawing (made with AI, pasted or uploaded as SVG): a copy, so it travels with the element. */
  art?: import('./lineart').CustomArt;
  /** Own colors (hex); unset = the slide's text / accent color. */
  colors?: { line?: string; accent?: string };
  /** Line weight multiplier (0.5–3, unset = 1). */
  weight?: number;
}

/** A table (Insert → Table): rows of plain-text cells; the first row can be a header. */
export interface TableElement extends BaseElement {
  kind: 'table';
  rows: string[][];
  /** First row is a header (default true). */
  header?: boolean;
  /** First column is a header too. */
  headCol?: boolean;
  look?: 'lines' | 'grid' | 'zebra' | 'cards';
  /** Header fill: 'accent' (default), 'fg', '' = none, or a color. */
  headFill?: string;
  /** Text size multiplier (0.6–2). */
  scale?: number;
  align?: 'left' | 'center' | 'right';
  /** A template's exact table drawing (columns, row fills, rules); replaces `look`. */
  design?: TableDesign;
}

/** Sizes are % of the slide's width. */
export interface TableDesign {
  size: number;
  /** Column widths, % of the table. */
  cols?: number[];
  aligns?: ('left' | 'center' | 'right')[];
  pad?: [y: number, x: number];
  /** Line height (default 1.5). */
  leading?: number;
  /** Cell text at the top instead of the middle. */
  top?: boolean;
  /** Outline and row rules. */
  border?: string;
  line?: string;
  head?: TableRowLook;
  /** Body rows, repeated in turn. */
  rows?: TableRowLook[];
  /** The last rows (subtotal, VAT, total), in order. */
  foot?: TableRowLook[];
}
export interface TableRowLook {
  fill?: string;
  color?: string;
  weight?: number;
  /** Row height. */
  h?: number;
}

export type ChartType = 'column' | 'bar' | 'line' | 'area' | 'donut' | 'pie';
export interface ChartSeries {
  name: string;
  values: number[];
  /** Unset = from the slide's accent (a palette for several series). */
  color?: string;
}
/** A chart drawn as SVG from its data (Insert → Chart; edit bar "Data"). */
export interface ChartElement extends BaseElement {
  kind: 'chart';
  type: ChartType;
  labels: string[];
  series: ChartSeries[];
  /** Show the values on the chart (default true). */
  values?: boolean;
  legend?: boolean;
  /** Grid lines behind bars / lines (default true). */
  grid?: boolean;
  /** Put before (e.g. "$") or after (e.g. "%") the values. */
  prefix?: string;
  suffix?: string;
  /** Text size multiplier (0.6–2). */
  scale?: number;
}

/** A video or embedded page (Insert → Video / embed): YouTube, Vimeo, Loom, Figma, a video file or any page. */
export interface EmbedElement extends BaseElement {
  kind: 'embed';
  url: string;
  /** Plays by itself when the slide shows (muted, as browsers require). */
  autoplay?: boolean;
  loop?: boolean;
  /** Corner radius, % of slide width. */
  radius?: number;
  /** Picture shown in the editor and before it plays (set for video files and unknown pages; a page's screenshot). */
  poster?: string;
  /** An uploaded HTML design (`POST /sites`), served sandboxed by the API: shown instead of `url`. */
  site?: UploadedSite;
  /** Pages and prototypes (Figma, a web link, an upload): the device they show in; unset / 'none' = a plain box. */
  frame?: MockupFrame;
  /** The element's own copy of a library mockup it shows in (like `ImageElement.mockup`). */
  mockup?: DeviceScene;
  /** Pages: the width the page is laid out at, px; unset = from the device (desktop 1440, tablet 820, phone 390). */
  viewport?: number;
  /** Presenting a page or prototype: 'click' (default) = its picture with "Try it", 'live' = running from the start. */
  start?: 'click' | 'live';
}

/**
 * Interactive HTML on a slide (a stepper, a price calculator, a live drawing…): one self-contained HTML document
 * run in a sandboxed iframe (scripts only, an opaque origin: it can't reach the app, the deck or anyone's sign-in).
 * It is laid out at `width` × (its box's height in proportion) px and scaled into its box, so it looks the same at any
 * size. The app hands it the deck's fonts (it loads none itself) and it passes the presenter's arrow keys back.
 */
export interface WidgetElement extends BaseElement {
  kind: 'widget';
  /** The whole document: markup, styles and scripts in one. At most WIDGET_HTML_MAX characters. */
  html: string;
  /** Shown in the editor (layers, the floating bar). */
  name?: string;
  /** The width it is laid out at, px (its height follows the box). Unset = its box's width on a 1280 px slide. */
  width?: number;
  /**
   * A built-in widget (pricing calculator, stepper, compare toggle, option switcher): its data, edited in the panel.
   * The document is made from it at render time in the slide's colors and fonts (`presetHtml`); `html` stays empty.
   */
  preset?: import('./widgets').WidgetPreset;
  /** Colors turned light ↔ dark (a fixed page switched to the other tone). */
  invert?: boolean;
  /** A working part of an imported HTML deck: the file itself runs, showing only this part. `html` stays empty. */
  live?: LivePart;
}

/** Where a working part of an imported deck is found in its file (API `import/live-page.ts` reads it in the frame). */
export interface LiveShow {
  /** How the file shows its slides; 'long' = one page, or a long page cut up. */
  mode: 'toggle' | 'scroll' | 'long';
  /** The slides, as places in the page ("#id/2/0"), and which one it is on. */
  slides: string[];
  at: number;
  /** What the file gives the slide it shows. */
  on: { classes: string[]; style: string; display: string };
  /** The page moved and scaled so the slide fills the view. */
  camera?: string;
  /** Height of a slide with more on it than fits, px. */
  tall?: number;
  /** The elements that make up the part; everything else is hidden. */
  targets: string[];
}

export interface LivePart {
  /** The imported file, stored like an uploaded design. */
  site: UploadedSite;
  /** The size the file is laid out at, px, and the piece of it this element shows. */
  view: { w: number; h: number };
  crop: { x: number; y: number; w: number; h: number };
  /** A picture of it: in the editor, thumbnails and the PDF, and until the file runs (or when it can't, offline). */
  poster: string;
  show: LiveShow;
  /** The file asks for a dark color scheme. */
  dark?: boolean;
}

/** Largest interactive HTML accepted, in characters. */
export const WIDGET_HTML_MAX = 400 * 1024;

/** An HTML design uploaded as a zip or one .html file: its files live under `sites/<id>/` (API `sites`). */
export interface UploadedSite {
  id: string;
  /** The page that opens first, relative to the site's root (e.g. "index.html"). */
  entry: string;
  /** The uploaded file's name, shown in the editor. */
  name: string;
}

export type DeckElement =
  | TextElement
  | ImageElement
  | ButtonElement
  | IconElement
  | LineArtElement
  | ShapeElement
  | TableElement
  | ChartElement
  | EmbedElement
  | WidgetElement;

/** Elements sized by their box's width and height (shapes, tables, charts, embeds), not by scale or text. */
export const sizedByBox = (el: { kind: string }): boolean =>
  el.kind === 'shape' || el.kind === 'table' || el.kind === 'chart' || el.kind === 'embed' || el.kind === 'widget';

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
  'mail',
  'phone',
  'map-pin',
] as const;
export type IconName = (typeof ICON_NAMES)[number];

export const LINEART_NAMES = [
  'speed',
  'mobile',
  'security',
  'cms',
  'growth',
  'commerce',
  'globe',
  'layers',
  'auth',
  'key',
  'car',
  'rocket',
  'chat',
  'analytics',
  'cloud',
  'code',
  'payment',
  'calendar',
  'search',
  'idea',
  'team',
  'mail',
  'location',
  'media',
  'database',
  'settings',
  'marketing',
  'health',
  'education',
  'delivery',
  'travel',
  'home',
  'ai',
] as const;
export type LineArtName = (typeof LINEART_NAMES)[number];

// ---------- Blocks ----------

/**
 * What a slide does in the deck: opens it (title), starts a part (section break), carries content (body) or ends it
 * (closing). Templates style each type, and "Apply to similar slides" copies a design between slides of one type.
 * Unset on a slide = from its block (`blockSlideType` in templates.ts).
 */
export type SlideType = 'title' | 'section' | 'body' | 'closing';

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
  | 'contact'
  /** An empty canvas: only what the PM inserts or types (free elements). */
  | 'blank';

/** Card look: per slide (`slide.cards`) or per card (`_card` on the card's item in the content). */
export interface CardStyle {
  /** Background color; 'none' = transparent. */
  bg?: string;
  border?: 'none' | 'line' | 'accent';
  /** Corner radius, % of slide width (0–3). */
  radius?: number;
  shadow?: boolean;
  /** Inner spacing multiplier (0.5–1.8). */
  pad?: number;
  /** A colored edge along the left side. */
  edge?: string;
}

/** Content key holding elements placed freely on a slide (Insert menu). */
export const FREE_KEY = '_free';
/** A new blank slide (an empty canvas). */
export function blankSlide(): Slide {
  return {
    id: `blank-${Math.random().toString(36).slice(2, 8)}`,
    block: 'blank',
    label: 'Blank',
    hidden: false,
    style: 'auto',
    surface: 'deck',
    accent: 'neutral',
    scene: { ...DEFAULT_SCENE },
    content: {},
  };
}

/** Item key holding a card's own look. */
export const CARD_KEY = '_card';
/** Item key holding where a whole card / item was moved, resized or rotated (an `ElementBox`; w and h % of slide). */
export const ITEM_BOX_KEY = '_box';

/** Content is block specific; leaves are DeckElements. */
export type Content = { [key: string]: ContentNode };
export type ContentNode = DeckElement | Content | ContentNode[] | string | number | boolean | null;

export interface Slide {
  id: string;
  block: BlockType;
  /** Which service line this slide belongs to; used by the Tech / Creative toggles. */
  service?: ServiceLine | 'core';
  /** Name shown in the slide rail. */
  label: string;
  /** Its role in the deck; unset = the block's own (cover = title, divider = section, contact = closing). */
  type?: SlideType;
  hidden?: boolean;
  style: SlideStyle;
  surface: SurfaceMode;
  /** Used when surface === 'custom'. */
  surfaceColor?: string;
  accent: AccentMode;
  scene: SceneSettings;
  /** Transition into this slide; unset = the deck's transition. */
  transition?: TransitionKind;
  /** A picture behind the whole slide, over its page color. */
  bg?: SlidePicture;
  /**
   * A page drawn to exact places (the Graphite and Line templates): always 16:9, scaled as a whole on any screen
   * instead of reflowing, without the template skin or footer.
   */
  fixed?: boolean;
  /** New decks from this template: whether Claude writes this page, and what it is for. Unset on a fixed page = write. */
  fill?: SlideFill;
  /** Template choices for blocks that offer them (awards, clientele, references…). */
  layout?: SlideLayout;
  /** Look of the cards on this slide (each card can override it with `_card` on its item). */
  cards?: CardStyle;
  /** Set on slides made from a work in the works library (switching the work off removes them). */
  workId?: string;
  /** This slide starts a section of the deck with this name (filmstrip / grid headers; editor only). */
  section?: string;
  /** Speaker notes: only the presenter sees them (presenter view); never in the client export. */
  notes?: string;
  content: Content;
}

/** What the deck builder does with a template page: Claude writes it, it stays as it is, or it shows library references. */
export interface SlideFill {
  mode: 'write' | 'keep' | 'references';
  /** What the page is for, told to Claude ("The three audiences: what they ask, where they land"). */
  guide?: string;
}

export interface SlidePicture {
  src: string;
  /** Switched off (the page color shows), kept to switch on again. */
  hidden?: boolean;
  /** The page's tone the texts had with this picture, for switching it on again. */
  tone?: 'dark' | 'light';
  opacity?: number;
  /** A second picture over it (film grain). */
  over?: { src: string; opacity?: number };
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
    /** A neutral (text / dark tone) for the palette. */
    neutral?: string;
  };
  /** Slide transitions when presenting (missing on old decks: DEFAULT_TRANSITION). */
  transition?: DeckTransition;
  /** Deck typography: font ids from FONTS for headings (display) and text (body). Unset = Poppins / Inter Tight. */
  fonts?: { display?: string; body?: string };
  /** Background scenes uploaded as HTML for this deck (slides pick one with scene.preset 'custom'). */
  scenes?: CustomScene[];
  /** The deck's own line drawings (Line art → Make your own); elements keep a copy in `LineArtElement.art`. */
  arts?: import('./lineart').CustomArt[];
  /** Deck-wide line art look (Look tab); a drawing's own `colors` / `weight` win. */
  artColors?: { line?: string; accent?: string; weight?: number };
  /**
   * A template's skin (`SKINS` in skins.ts): its own page colors and a stylesheet for every slide
   * (class `skin-<id>`), so a template can carry a whole look (type, rules, backgrounds). Unset = the house look.
   */
  skin?: string;
  /** The brand kit last applied (brand kits library); its colors show as swatches in the color pickers. */
  brandKit?: { id: string; name: string; colors: string[] };
}

/** Where a pitch stands with the client. */
export type DeckStage = 'draft' | 'sent' | 'won' | 'lost';
export const DECK_STAGES: { value: DeckStage; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  { value: 'sent', label: 'Sent' },
  { value: 'won', label: 'Won' },
  { value: 'lost', label: 'Lost' },
];
export const isDeckStage = (v: unknown): v is DeckStage => DECK_STAGES.some((s) => s.value === v);
export const deckStage = (d: { settings?: Pick<DeckSettings, 'stage'> }): DeckStage => d.settings?.stage ?? 'draft';

export interface DeckSettings {
  /**
   * Where the pitch stands (Decks page, Client views). Unset = draft. The API owns it: saving a deck keeps the stored
   * one, only `PUT /decks/:id/stage` and the first share link change it.
   */
  stage?: Exclude<DeckStage, 'draft'>;
  /** Review / approval state (top bar). Unset = draft. */
  review?: import('./collab').DeckReview;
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
  /** Set when this deck is a template (Templates library), not a client deck. Its title is the template's name. */
  template?: TemplateInfo;
  /** The template whose design this deck took last (new deck, Switch template); "Also save to template" updates it. */
  templateId?: string;
}

/** What makes a deck a template. `official` is set by admins only (the API keeps it as stored for everyone else). */
export interface TemplateInfo {
  /** A COdesign template: only admins change it; everyone uses it. Unset = a PM's own draft. */
  official?: boolean;
  /** One line on the look ("Quiet, black and white, thin line drawings"). */
  description?: string;
  /** Starter templates: the version of the API's seed it was written from (API-owned; a newer seed refreshes it). */
  seed?: number;
  /** A starter template an admin removed (API-owned): off every list until brought back; still what a deck falls back on. */
  removed?: boolean;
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
  meta: { title?: string; client?: string; via?: 'web' | 'mcp'; siteName?: string; from?: 'builder' | 'duplicate' | 'import'; /** The connected agent that did it ("Claude"). */ agent?: string };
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
export type DeckSummary = Pick<
  Deck,
  'id' | 'title' | 'client' | 'createdBy' | 'createdById' | 'createdVia' | 'updatedAt' | 'template' | 'templateId'
> & {
  theme?: Deck['theme'];
  settings?: Deck['settings'];
  /** The first slide shown when presenting. */
  cover?: Slide;
  /** Slides shown when presenting. */
  slideCount?: number;
};
