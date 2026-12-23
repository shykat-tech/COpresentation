import { FREE_KEY, type ContentNode, type DeckElement, type Slide, type TextElement } from './deck';
import { FONT_ADVANCES, FONT_CHARS } from './font-widths';

/**
 * New words on a page drawn to exact places (`Slide.fixed`): each text still has to end before whatever comes below it.
 * There is no browser here (the deck builder runs on the server), so lines are estimated from the letters' widths and
 * checked against the template's own text, which is known to fit.
 */

/** Width of a character in em; letters a font's table doesn't have (Bangla, accents) by a rough guess. */
const advances = new Map<string, Map<string, number>>();
function charWidth(font: string, c: string): number {
  let table = advances.get(font);
  if (!table) {
    const packed = FONT_ADVANCES[font];
    table = new Map([...FONT_CHARS].map((ch, i) => [ch, parseInt(packed.slice(i * 2, i * 2 + 2), 36) / 100]));
    advances.set(font, table);
  }
  return table.get(c) ?? (/[\u0900-\u0fff\u3000-\u9fff]/.test(c) ? 0.85 : 0.62);
}

const ASPECT = 16 / 9;
const MARGIN = 95;
/** New words must fit a little inside their box: browsers round letters their own way. */
const SURE = 0.96;

/** `fonts`: what the deck's own heading and text fonts are. */
const textWidth = (s: string, el: TextElement, size: number, k: number, fonts: PageFonts) => {
  const f = el.style?.font;
  const own = !f || f === 'display' || f === 'body' ? fonts[f === 'display' || (!f && el.role === 'title') ? 'display' : 'body'] : f;
  const font = own && FONT_ADVANCES[own] ? own : 'dm-sans';
  const { stretch = 100, tracking = 0, weight = 400 } = el.style ?? {};
  // Bolder letters are a little wider.
  const em = [...s].reduce((n, c) => n + charWidth(font, c) * (stretch / 100) * (1 + Math.max(0, weight - 400) / 6000) + tracking, 0);
  return em * size * k;
};

export type PageFonts = { display?: string; body?: string };

/** Lines a text takes in a box `w` wide, breaking between words. */
function rows(value: string, el: TextElement, size: number, w: number, k: number, fonts: PageFonts): number {
  let n = 0;
  for (const line of value.split('\n')) {
    let x = 0;
    n++;
    for (const word of line.split(' ')) {
      const ww = textWidth(word, el, size, k, fonts);
      const gap = x ? textWidth(' ', el, size, k, fonts) : 0;
      if (x && x + gap + ww > w) {
        n++;
        x = ww;
      } else x += gap + ww;
    }
  }
  return n;
}

const placed = (el: DeckElement) => !el.hidden && el.box?.x !== undefined && el.box.y !== undefined;

/** The page's room around a text: where the next thing below starts, and how far right it may reach. */
function around(list: DeckElement[], at: number, w: number, lineH: number): { bottom: number; right: number } {
  const { x = 0, y = 0 } = list[at].box ?? {};
  let bottom = 97;
  let right = MARGIN;
  list.forEach((o, i) => {
    // An interactive part draws somewhere in its box, often round the texts: next to one, a text keeps its width
    // (switched off too: a new one is about to be built there).
    if (o.kind === 'widget') {
      const top = o.box?.y ?? 0;
      if (top < y + lineH && top + (o.box?.h ?? 100) > y && (o.box?.x ?? 0) + (o.box?.w ?? 100) > x + w) right = Math.min(right, x + w * 1.08);
      return;
    }
    if (i === at || !placed(o)) return;
    const [ox, oy, ow, oh] = [o.box!.x!, o.box!.y!, o.box!.w ?? 0, o.box!.h ?? 0];
    if (ox <= x + 0.1 && oy <= y + 0.1 && ox + ow > x && oy + oh > y && oh > 4) {
      // The card it sits in.
      bottom = Math.min(bottom, oy + oh - 1);
      right = Math.min(right, ox + ow - Math.max(0.8, x - ox));
    } else {
      if (oy > y + lineH * 0.6 && ox < x + w && ox + ow > x) bottom = Math.min(bottom, oy);
      if (ox > x + 1 && oy < y + lineH && oy + (oh || lineH) > y) right = Math.min(right, ox - 1.5);
    }
  });
  return { bottom, right };
}

/**
 * `next` = the page `before` with other words (same elements). Texts that grew past their place get a wider box where the
 * page is empty beside them, else a smaller size, together with the texts of the same kind so lists stay even.
 * `names`: what {client} reads as, before and after. `fonts`: the deck's own heading and text font.
 */
export function fitPage<S extends Slide>(before: Slide, next: S, names?: { before: string; after: string }, fonts: PageFonts = {}): S {
  const a = before.content[FREE_KEY] as unknown as DeckElement[] | undefined;
  const b = next.content[FREE_KEY] as unknown as DeckElement[] | undefined;
  if (!next.fixed || !Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return next;
  const say = (s: string, name?: string) => (name ? s.split('{client}').join(name) : s);
  const kind = (el: TextElement) => [el.role, el.style?.size, el.style?.font, el.style?.weight].join('|');
  const shrink = new Map<string, number>();
  const count = new Map<string, number>();
  for (const el of b) if (el.kind === 'text' && !el.hidden) count.set(kind(el), (count.get(kind(el)) ?? 0) + 1);

  const list = b.map((el, i) => {
    const old = a[i];
    if (el.kind !== 'text' || old.kind !== 'text' || !placed(el) || !el.style?.size || !el.box?.w) return el;
    const [was, now] = [say(old.value, names?.before), say(el.value, names?.after)];
    if (was === now) return el;
    const size = el.style.size;
    const w = el.box.w;
    const lineH = size * (el.style.leading ?? 1.3) * ASPECT;
    const { bottom, right } = around(b, i, w, lineH);
    const fits = Math.max(1, Math.floor((bottom - el.box.y! + lineH * 0.2) / lineH));
    // The template's own words fit: an estimate that says otherwise is too wide for this font.
    let k = 1;
    while (k > 0.7 && rows(was, old, size, w, k, fonts) > fits) k -= 0.03;
    const base = rows(was, old, size, w, k, fonts);
    // One line stays one line (a title over two reads as a mistake); longer texts may use the room below.
    const allowed = base === 1 && (el.role === 'title' || el.role === 'eyebrow') ? 1 : Math.max(base, fits);
    if (rows(now, el, size, w * SURE, k, fonts) <= allowed) return el;
    let box = el.box;
    if (!el.style.align && right > el.box.x! + w) {
      const need = Math.max(...now.split('\n').map((l) => textWidth(l, el, size, k, fonts))) * 1.06;
      box = { ...el.box, w: Math.round(Math.min(right - el.box.x!, Math.max(w, need)) * 1000) / 1000 };
      if (rows(now, el, size, box.w! * SURE, k, fonts) <= allowed) return { ...el, box };
    }
    const least = (count.get(kind(el)) ?? 1) > 2 ? 0.8 : 0.6;
    let f = 1;
    while (f > least) {
      f -= 0.02;
      const h = Math.max(allowed, allowed > 1 ? Math.floor((bottom - el.box.y!) / (lineH * f) - 0.25) : 1);
      if (rows(now, el, size * f, box.w! * SURE, k, fonts) <= h) break;
    }
    shrink.set(kind(el), Math.min(shrink.get(kind(el)) ?? 1, f));
    return { ...el, box };
  });
  const out = shrink.size
    ? list.map((el) => {
        const f = el.kind === 'text' && !el.hidden ? shrink.get(kind(el)) : undefined;
        return f && el.kind === 'text' ? { ...el, style: { ...el.style, size: Math.round(el.style!.size! * f * 1000) / 1000 } } : el;
      })
    : list;
  return { ...next, content: { ...next.content, [FREE_KEY]: out as unknown as ContentNode } };
}
