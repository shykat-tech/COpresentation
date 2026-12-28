/* eslint-disable @typescript-eslint/no-explicit-any */
export interface FitText {
  html: string;
  value: string;
  lines?: string[];
  /** Width of its longest line (by letters) in the original. */
  ink?: number;
  family: string;
  size: number;
  weight: number;
  italic: boolean;
  upper: boolean;
  leading: number;
  tracking: number;
  stretch: number;
  align: 'left' | 'center' | 'right';
  width: number;
  /** Set in the very typeface of the original: its size is right already. */
  same: boolean;
  /** The file didn't say how bold: found by the letters' width. */
  unsure: boolean;
  /** Drawn with evened-out lines on a slide (headings). */
  balance: boolean;
}
export interface FitResult {
  size: number;
  /** Change of the box's width, px. */
  widen: number;
  /** Line breaks to write into the text so it keeps the original's lines. */
  breaks: boolean;
  weight?: number;
  /** From the box's top to where the first line stands, px. */
  rise: number;
}

/**
 * Runs in the measuring page, where our own fonts are loaded: finds the size and width at which each text breaks its
 * lines like the original. Self-contained (page.evaluate).
 */
export async function fitTexts(texts: FitText[]): Promise<FitResult[]> {
  const faces = new Set(texts.map((t) => `${t.italic ? 'italic ' : ''}${t.weight} 40px ${t.family}`));
  await Promise.all([...faces].map((f) => (document as any).fonts.load(f, 'Hamburgefonstiv 0123').catch(() => undefined)));
  await (document as any).fonts.ready;
  const el = document.createElement('div');
  document.body.append(el);
  const range = document.createRange();
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  const set = (t: FitText, size: number, width: number | null) => {
    el.style.cssText = `position:absolute;left:0;top:0;margin:0;font-family:${t.family};font-size:${size}px;font-weight:${t.weight};font-style:${t.italic ? 'italic' : 'normal'};font-stretch:${t.stretch}%;line-height:${t.leading * t.size}px;letter-spacing:${t.tracking}em;text-transform:${t.upper ? 'uppercase' : 'none'};text-align:${t.align};text-rendering:geometricPrecision;white-space:${width === null ? 'pre' : 'pre-line'};text-wrap-style:${t.balance && width !== null ? 'balance' : 'auto'};width:${width === null ? 'max-content' : width + 'px'}`;
  };
  /** The lines as they break now. */
  const lines = () => {
    const out: { text: string; bottom: number; left: number }[] = [];
    let hard = false;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const n = walk.currentNode;
      let at = 0;
      for (const word of n.textContent!.split(/(\s+)/)) {
        const from = at;
        at += word.length;
        if (!word) continue;
        const last = out[out.length - 1];
        if (/^\s+$/.test(word)) {
          if (word.includes('\n')) hard = true;
          if (last) last.text += ' ';
          continue;
        }
        range.setStart(n, from);
        range.setEnd(n, at);
        const q = range.getClientRects()[0];
        if (!q) continue;
        if (!last || hard || (q.top + q.bottom) / 2 > last.bottom - 1) out.push({ text: word, bottom: q.bottom, left: q.left });
        else (last.text += word), (last.bottom = Math.max(last.bottom, q.bottom));
        hard = false;
      }
    }
    return out.map((l) => norm(l.text));
  };
  const widthOf = (t: FitText, size: number, words: string) => {
    set(t, size, null);
    el.textContent = words;
    return el.getBoundingClientRect().width;
  };
  /** Width of each original line with its bold words and all. */
  const widthsOf = (t: FitText, size: number, want: string[]) => {
    set(t, size, null);
    el.innerHTML = t.html.replace(/<br\s*\/?>|\n/gi, ' ');
    const bits: { n: number; l: number; r: number }[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const n = walk.currentNode;
      for (const m of n.textContent!.matchAll(/\S+/g)) {
        range.setStart(n, m.index);
        range.setEnd(n, m.index + m[0].length);
        const q = range.getBoundingClientRect();
        bits.push({ n: m[0].length, l: q.left, r: q.right });
      }
    }
    let i = 0;
    return want.map((line) => {
      let left = line.replace(/\s/g, '').length;
      const from = bits[i]?.l ?? 0;
      let to = from;
      while (left > 0 && i < bits.length) (left -= bits[i].n), (to = bits[i++].r);
      return to - from;
    });
  };
  const riseOf = (t: FitText, size: number) => {
    set(t, size, null);
    el.innerHTML = '<span style="display:inline-block;width:0;height:0"></span>x';
    return el.firstElementChild!.getBoundingClientRect().bottom - el.getBoundingClientRect().top;
  };
  const out: FitResult[] = [];
  for (const t of texts) {
    let size = t.size;
    const want = t.lines?.map(norm).filter(Boolean);
    if (!want?.length) {
      out.push({ size, widen: 0, breaks: false, rise: riseOf(t, size) });
      continue;
    }
    // Another typeface: as large as the original's longest line allows.
    const longest = t.lines!.reduce((a, b) => (b.trim().length > a.trim().length ? b : a)).trim();
    let weight: number | undefined;
    if (t.same && t.unsure && t.ink && longest.length > 5) {
      const miss = (w: number) => Math.abs(widthOf({ ...t, weight: w }, size, longest) - t.ink!) / t.ink!;
      const best = [400, 300, 500, 200, 600, 700].map((w) => ({ w, off: miss(w) })).reduce((a, b) => (b.off < a.off - 0.004 ? b : a));
      if (best.w !== t.weight) t.weight = weight = best.w;
    }
    if (!t.same && t.ink) {
      const ratio = t.ink / Math.max(1, widthOf(t, size, longest));
      if (ratio < 0.99 || ratio > 1.03) size = t.size * Math.min(1.06, Math.max(0.8, ratio));
    }
    const max = Math.max(...(t.html.includes('<') ? widthsOf(t, size, want) : t.lines!.map((l) => widthOf(t, size, l.trim()))));
    el.innerHTML = t.html;
    const same = (width: number, s = size) => {
      set(t, s, width);
      const now = lines();
      return now.length === want.length && now.every((l, i) => l === want[i]);
    };
    let widen = 0;
    let breaks = false;
    if (want.length === 1) {
      widen = Math.max(0, max + size * 0.12 - t.width);
    } else if (!same(t.width)) {
      const tries = [1.01, 0.99, 1.025, 0.975, 1.05, 0.95, 1.08].map((k) => t.width * k);
      const hit = tries.find((x) => x >= max && same(x));
      if (hit) widen = hit - t.width;
      else if (want.length <= 4) {
        breaks = true;
        widen = Math.max(0, max + size * 0.12 - t.width);
      } else {
        // A long text may break elsewhere, but never takes more lines than it had.
        for (let s = size; s > t.size * 0.78; s *= 0.985) {
          set(t, s, t.width);
          size = s;
          if (lines().length <= want.length) break;
        }
      }
    }
    out.push({ size, widen, breaks, rise: riseOf(t, size), ...(weight ? { weight } : {}) });
  }
  el.remove();
  return out;
}
