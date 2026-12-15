import type { TextElement } from './deck';

// Inline text formatting ("rich" text): a tiny allowlist sanitizer that needs no DOM,
// so the editor, the offline player and the API all read it the same way.

const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*(,\s*[\d.]+\s*)?\))$/i;
const FORMAT_RE = /<(b|i|u|s|mark|span)\b/;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(s: string): string {
  return s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function styleValue(style: string, prop: string): string | undefined {
  const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'i').exec(style);
  const v = m?.[1].trim();
  return v && COLOR_RE.test(v) ? v : undefined;
}

function attr(attrs: string, name: string): string {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(attrs);
  return decodeEntities(m ? (m[2] ?? m[3] ?? m[4] ?? '') : '');
}

/**
 * Keep only b / i / u / s / mark / br and spans with a text or highlight color; everything else
 * is unwrapped to its text. strong/em/font and the browser's styled spans map onto those.
 */
export function sanitizeRich(html: string): string {
  let out = '';
  const stack: { name: string; close: string }[] = [];
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>|([^<]+)|</g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[4] !== undefined || m[2] === undefined) {
      out += escapeHtml(decodeEntities(m[4] ?? '<'));
      continue;
    }
    const closing = m[1] === '/';
    const name = m[2].toLowerCase();
    const attrs = m[3] ?? '';
    if (!closing && (name === 'script' || name === 'style')) {
      const end = html.toLowerCase().indexOf(`</${name}`, re.lastIndex);
      re.lastIndex = end < 0 ? html.length : end;
      continue;
    }
    if (name === 'br') {
      if (!closing) out += '<br>';
      continue;
    }
    if (closing) {
      const i = stack.map((x) => x.name).lastIndexOf(name);
      if (i < 0) continue;
      while (stack.length > i) out += stack.pop()!.close;
      continue;
    }
    if (attrs.trim().endsWith('/')) continue; // other self-closing tags carry no text
    const tag = { b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', s: 's', mark: 'mark' }[name];
    let open = tag ? `<${tag}>` : '';
    let close = tag ? `</${tag}>` : '';
    if (tag || name === 'span' || name === 'font') {
      // Colors may sit on any of these (Chrome writes <b style="background-color:…">).
      const style = attr(attrs, 'style');
      const color =
        styleValue(style, 'color') ?? (name === 'font' ? styleValue(`color:${attr(attrs, 'color')}`, 'color') : undefined);
      const bg = styleValue(style, 'background-color') ?? styleValue(style, 'background');
      const css = [color && `color:${color}`, bg && `background-color:${bg}`].filter(Boolean).join(';');
      if (css) [open, close] = [`${open}<span style="${css}">`, `</span>${close}`];
      // Bold / italic / underline the browser wrote as CSS.
      if (/font-weight\s*:\s*(bold|[6-9]00)/i.test(style)) [open, close] = [open + '<b>', '</b>' + close];
      if (/font-style\s*:\s*italic/i.test(style)) [open, close] = [open + '<i>', '</i>' + close];
      if (/text-decoration[^;]*underline/i.test(style)) [open, close] = [open + '<u>', '</u>' + close];
    } else if ((name === 'div' || name === 'p') && out) open = '<br>'; // a new line typed as a block
    out += open;
    stack.push({ name, close });
  }
  while (stack.length) out += stack.pop()!.close;
  // Drop empty formatting left behind by deletions.
  let prev = '';
  while (prev !== out) {
    prev = out;
    out = out.replace(/<(b|i|u|s|mark|span)(?: [^>]*)?><\/\1>/g, '');
  }
  return out;
}

/** The plain text of rich HTML (br → newline). */
export function richText(html: string): string {
  return decodeEntities(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ''));
}

export function hasFormatting(html: string): boolean {
  return FORMAT_RE.test(html);
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Sanitized formatting to render for a text element, or null when it has none or it is stale. */
export function richFor(el: TextElement): string | null {
  if (!el.rich) return null;
  const html = sanitizeRich(el.rich);
  if (!hasFormatting(html) || norm(richText(html)) !== norm(el.value)) return null;
  return html;
}
