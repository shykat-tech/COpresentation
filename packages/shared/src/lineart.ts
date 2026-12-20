/**
 * The PM's own line drawings: made with AI, pasted or uploaded as SVG. Stored as plain path data (no markup, no
 * scripts, no styles), drawn by the app's LineArt renderer in the slide's colors with the same draw-in motion as
 * the built-in drawings. `parseArtSvg` turns any SVG into that; `artSvg` turns it back into SVG to edit.
 */

/**
 * How a part is drawn: line (text color, the default), soft (a quieter line), accent (accent color), dash (dashed
 * connector), glass (a faint panel fill for depth), tint (a soft wash of the accent color), dot (a glowing accent dot).
 */
export type ArtTone = 'line' | 'soft' | 'accent' | 'dash' | 'glass' | 'tint' | 'dot';
export const ART_TONES: ArtTone[] = ['line', 'soft', 'accent', 'dash', 'glass', 'tint', 'dot'];

export interface ArtPath {
  /** SVG path data. */
  d: string;
  /** Drawn in the slide's accent color (older drawings; same as tone 'accent'). */
  accent?: boolean;
  /** How it's drawn (unset = line, or accent when `accent`). */
  tone?: ArtTone;
}

export interface CustomArt {
  id: string;
  name: string;
  /** Four numbers, e.g. "0 0 200 200" (the default). */
  viewBox?: string;
  paths: ArtPath[];
}

/** Most drawings a deck keeps; most paths and path data in one drawing. */
export const CUSTOM_ART_MAX = 60;
export const ART_MAX_PATHS = 80;
export const ART_MAX_D = 60_000;
export const ART_VIEWBOX = '0 0 200 200';

const NUM = String.raw`-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?`;
const D_OK = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]*$/;

/** Path data with nothing but commands and numbers (anything else is refused). */
export function cleanPathData(d: unknown): string | null {
  if (typeof d !== 'string') return null;
  const v = d.replace(/\s+/g, ' ').trim();
  if (!v || v.length > ART_MAX_D || !D_OK.test(v) || !/^[Mm]/.test(v)) return null;
  return v;
}

function cleanViewBox(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const n = v.trim().split(/[\s,]+/).map(Number);
  if (n.length !== 4 || n.some((x) => !Number.isFinite(x)) || n[2] <= 0 || n[3] <= 0) return undefined;
  const box = n.map((x) => Math.round(x * 1000) / 1000).join(' ');
  return box === ART_VIEWBOX ? undefined : box;
}

/** A stored / received drawing made safe (unknown fields dropped, bad paths left out). */
export function cleanArt(raw: unknown): CustomArt | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const paths = (Array.isArray(r.paths) ? r.paths : [])
    .slice(0, ART_MAX_PATHS)
    .map((p) => {
      const o = (p ?? {}) as Record<string, unknown>;
      const d = cleanPathData(o.d);
      const tone = ART_TONES.includes(o.tone as ArtTone) && o.tone !== 'line' ? (o.tone as ArtTone) : undefined;
      return d ? ({ d, ...(o.accent === true && { accent: true }), ...(tone && { tone }) } as ArtPath) : null;
    })
    .filter((p): p is ArtPath => !!p);
  if (!paths.length) return null;
  const viewBox = cleanViewBox(r.viewBox);
  return {
    id: typeof r.id === 'string' && r.id ? r.id.slice(0, 40) : newArtId(),
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 40) : 'My drawing',
    ...(viewBox && { viewBox }),
    paths,
  };
}

export const newArtId = () => `art-${Math.random().toString(36).slice(2, 9)}`;

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag))) out[m[1].toLowerCase()] = m[3] ?? m[4] ?? '';
  return out;
}

const num = (v: string | undefined, fallback = 0) => {
  const n = parseFloat(v ?? '');
  return Number.isFinite(n) ? n : fallback;
};
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Basic shapes as path data. */
function shapeToPath(name: string, a: Record<string, string>): string | null {
  switch (name) {
    case 'path':
      return a.d ?? null;
    case 'line':
      return `M${r3(num(a.x1))} ${r3(num(a.y1))} L${r3(num(a.x2))} ${r3(num(a.y2))}`;
    case 'polyline':
    case 'polygon': {
      const pts = (a.points ?? '').match(new RegExp(NUM, 'gi'))?.map(Number) ?? [];
      if (pts.length < 4) return null;
      let d = `M${pts[0]} ${pts[1]}`;
      for (let i = 2; i + 1 < pts.length; i += 2) d += ` L${pts[i]} ${pts[i + 1]}`;
      return name === 'polygon' ? `${d} Z` : d;
    }
    case 'circle':
    case 'ellipse': {
      const cx = num(a.cx);
      const cy = num(a.cy);
      const rx = name === 'circle' ? num(a.r) : num(a.rx);
      const ry = name === 'circle' ? num(a.r) : num(a.ry);
      if (rx <= 0 || ry <= 0) return null;
      return `M${r3(cx - rx)} ${r3(cy)} a${r3(rx)} ${r3(ry)} 0 1 0 ${r3(2 * rx)} 0 a${r3(rx)} ${r3(ry)} 0 1 0 ${r3(-2 * rx)} 0`;
    }
    case 'rect': {
      const x = num(a.x);
      const y = num(a.y);
      const w = num(a.width);
      const h = num(a.height);
      if (w <= 0 || h <= 0) return null;
      const rx = Math.min(w / 2, num(a.rx ?? a.ry, 0));
      const ry = Math.min(h / 2, num(a.ry ?? a.rx, 0));
      if (!rx || !ry) return `M${r3(x)} ${r3(y)} h${r3(w)} v${r3(h)} h${r3(-w)} Z`;
      return (
        `M${r3(x + rx)} ${r3(y)} h${r3(w - 2 * rx)} a${r3(rx)} ${r3(ry)} 0 0 1 ${r3(rx)} ${r3(ry)} v${r3(h - 2 * ry)} ` +
        `a${r3(rx)} ${r3(ry)} 0 0 1 ${r3(-rx)} ${r3(ry)} h${r3(-(w - 2 * rx))} a${r3(rx)} ${r3(ry)} 0 0 1 ${r3(-rx)} ${r3(-ry)} ` +
        `v${r3(-(h - 2 * ry))} a${r3(rx)} ${r3(ry)} 0 0 1 ${r3(rx)} ${r3(-ry)} Z`
      );
    }
    default:
      return null;
  }
}

/**
 * Any SVG (pasted, uploaded or written by AI) → a drawing: every path, line, polyline, polygon, rect, circle and
 * ellipse becomes path data; one marked accent (class / data-accent / id containing "accent") is drawn in the
 * accent color. Transforms, fills, text and pictures are left out. Returns null when nothing drawable is in it.
 */
export function parseArtSvg(svg: string, name = 'My drawing'): CustomArt | null {
  if (typeof svg !== 'string' || !svg.trim()) return null;
  const src = svg.slice(0, 400_000).replace(/<!--[\s\S]*?-->/g, '');
  const root = /<svg\b[^>]*>/i.exec(src)?.[0];
  const ra = root ? attrs(root) : {};
  let viewBox = cleanViewBox(ra.viewbox);
  if (!viewBox && root && ra.width && ra.height) viewBox = cleanViewBox(`0 0 ${num(ra.width)} ${num(ra.height)}`);
  const paths: ArtPath[] = [];
  // Groups marked accent make their children accent.
  const re = /<(\/?)(g|path|line|polyline|polygon|circle|ellipse|rect)\b([^>]*?)\/?>/gi;
  const accentStack: boolean[] = [];
  let m: RegExpExecArray | null;
  const isAccent = (a: Record<string, string>) =>
    /\baccent\b/i.test(a.class ?? '') || 'data-accent' in a || /accent/i.test(a.id ?? '');
  /** The tone named in class="…" (soft, dash, glass, tint, dot, accent), if any. */
  const toneOf = (a: Record<string, string>): ArtTone | undefined => {
    const c = ` ${(a.class ?? '').toLowerCase()} `;
    return (['soft', 'dash', 'glass', 'tint', 'dot', 'accent'] as ArtTone[]).find((t) => c.includes(` ${t} `));
  };
  while ((m = re.exec(src)) && paths.length < ART_MAX_PATHS) {
    const tag = m[2].toLowerCase();
    if (tag === 'g') {
      if (m[1]) accentStack.pop();
      else if (!/\/>$/.test(m[0])) accentStack.push(isAccent(attrs(m[3])) || accentStack.some(Boolean));
      continue;
    }
    if (m[1]) continue;
    const a = attrs(m[3]);
    const d = cleanPathData(shapeToPath(tag, a));
    if (!d) continue;
    const accent = isAccent(a) || accentStack.some(Boolean);
    // A filled shape without a stroke (from another tool) becomes a panel: glass, or tint when it's the accent.
    const filled = a.fill && a.fill !== 'none' && (!a.stroke || a.stroke === 'none');
    const tone = toneOf(a) ?? (filled ? (accent ? 'tint' : 'glass') : accent ? 'accent' : undefined);
    paths.push({ d, ...(tone && tone !== 'line' && { tone }), ...(tone === 'accent' && { accent: true }) });
  }
  if (!paths.length) return null;
  const title = /<title>([^<]{1,60})<\/title>/i.exec(src)?.[1]?.trim();
  return { id: newArtId(), name: (title || name).slice(0, 40), ...(viewBox && { viewBox }), paths };
}

/** A drawing back to SVG markup (to show and edit as code). */
export function artSvg(art: CustomArt): string {
  const lines = art.paths.map((p) => {
    const tone = p.tone ?? (p.accent ? 'accent' : undefined);
    return `  <path${tone && tone !== 'line' ? ` class="${tone}"` : ''} d="${p.d}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${art.viewBox ?? ART_VIEWBOX}" fill="none" stroke="currentColor">\n  <title>${art.name.replace(/[<>&]/g, '')}</title>\n${lines.join('\n')}\n</svg>`;
}

/** The rules for writing a drawing: the app's AI uses them, and "Copy prompt" hands them to the PM's own AI. */
export const LINEART_RULES = `Write ONE premium line-art illustration as an SVG for a pitch-deck slide, in the style of modern product
illustrations (Stripe, Linear, Vercel): a main subject with depth, floating UI cards, soft color washes and small
glowing details. Not a plain icon.

Format (follow exactly):
- <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" fill="none" stroke="currentColor">, a <title> with a
  short name (2-3 words), then only <path>, <line>, <polyline>, <polygon>, <rect>, <circle>, <ellipse> elements.
  No text, no <image>, no gradients, no filters, no transforms, no style attributes, no scripts.
- Give each element ONE class for how it is drawn (the app sets the colors in the slide's theme):
  (no class) = the main outline, 1px in the text color.
  class="soft" = quieter secondary lines (details, inner lines, text lines on cards).
  class="accent" = 1 to 4 highlight strokes in the accent color: what tells the idea (a check, a route, an arrow).
  class="dash" = a dashed connector, path or motion line.
  class="glass" = a faint filled panel for depth: give every main shape and floating card a glass copy UNDER its
    outline (same shape, glass first, then the outline).
  class="tint" = a soft wash of the accent color: one large rounded shape behind the subject, offset up-right, and
    small fills inside accent shapes.
  class="dot" = small glowing accent dots (circles r 2-4): data points, notifications, sparkle.
- Composition: a tint wash at the back; the main subject (glass + outline) large and slightly left of centre; one or
  two small floating cards (rounded rect r 8-10, glass + outline, two soft text lines and one accent mark) overlapping
  its edge; dashed connectors; a few dots and a four-point sparkle. Everything inside 10..190, filling about 80%.
- Clean geometry: rounded rectangles (r 8-16), circles, smooth arcs; 1-2 levels of detail, no hatching, no clutter,
  no tiny text. 14 to 32 elements. Order: back to front (tint, panels, outlines, details, accents, dots last).

Answer with the SVG only, no explanation.`;

/** A ready prompt for the PM's own AI (Claude, ChatGPT…), with what they want if they typed it. */
export function lineArtPrompt(idea?: string): string {
  const want = idea?.trim();
  return `${LINEART_RULES}\n\nThe drawing: ${want || '<describe what it should show, e.g. "a secure sign-in", "a car driving on a road">'}`;
}
