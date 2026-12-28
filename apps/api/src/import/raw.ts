import type { LiveShow } from '@pm-deck/shared';

/** A page read from a file, before it becomes a slide: everything in pixels of a 16:9 page `VIEW.width` wide. */
export const VIEW = { width: 1440, height: 810 };
/** Pictures are taken at this many pixels per page pixel: sharp on large screens. */
export const SHOT_SCALE = 2;

export interface RawBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface RawBase {
  box: RawBox;
  rotate?: number;
  opacity?: number;
  link?: string;
}

export interface RawText extends RawBase {
  kind: 'text';
  value: string;
  /** With colors, bold… of parts of it (limited HTML, see shared rich.ts). */
  rich?: string;
  /** Where the original breaks its lines (when it could be read). */
  lines?: string[];
  /** How wide its longest line (by letters) is in the original, px. */
  ink?: number;
  /** Where its first line stands, px from the page's top (PDF: more exact than the box). */
  baseline?: number;
  /** The file doesn't say how bold it is. */
  unsure?: boolean;
  heading?: boolean;
  style: {
    size: number;
    color: string;
    weight: number;
    /** The original's CSS font list, e.g. `"Inter", sans-serif`. */
    family: string;
    leading: number;
    tracking?: number;
    italic?: boolean;
    upper?: boolean;
    /** Letter width in % (fonts with a width axis). */
    stretch?: number;
    align?: 'center' | 'right';
    outline?: number;
    outlineColor?: string;
    hollow?: boolean;
    /** Fades out towards its end. */
    gradient?: boolean;
  };
}

export interface RawShape extends RawBase {
  kind: 'shape';
  shape: 'rect' | 'pill' | 'circle';
  fill: string;
  stroke?: string;
  strokeW?: number;
  radius?: number;
}

export interface RawPicture extends RawBase {
  kind: 'picture';
  alt: string;
  /** How to photograph it (HTML), or the picture itself. */
  shot?: { id: number; mode: 'own' | 'whole' };
  /** Belongs to this working part of the slide (their order as found). */
  live?: number;
  bytes?: Buffer;
  /** Bytes as base64, on their way out of the browser. */
  data?: string;
}

export interface RawTable extends RawBase {
  kind: 'table';
  rows: string[][];
  header: boolean;
  design: {
    size: number;
    cols: number[];
    aligns: ('left' | 'center' | 'right')[];
    pad: [number, number];
    leading: number;
    top?: boolean;
    border: string;
    line: string;
    head: { fill: string; color: string; weight: number; h: number };
    rows: { fill: string; color: string; weight: number; h: number }[];
  };
}

/** A part that keeps working: the file itself, showing only this (see live-page.ts). `bytes` = how it looks. */
export interface RawLive extends RawBase {
  kind: 'live';
  name: string;
  bytes: Buffer;
  /** The HTML file it is in. */
  entry: string;
  show: LiveShow;
  dark?: boolean;
}

export type RawItem = RawText | RawShape | RawPicture | RawTable | RawLive;

export interface RawPage {
  surface: string;
  backdrop?: Buffer;
  items: RawItem[];
  /** Words of the page that ended up inside a picture, or a name it gives itself. */
  label?: string;
  notes?: string;
  /** Has parts that move or react in the original and came in as pictures. */
  live?: boolean;
  /** The file leaves this page out when presenting. */
  hidden?: boolean;
  /** Everything but the texts is one picture. */
  flat?: boolean;
}

export type Progress = (done: number, total: number) => void;
