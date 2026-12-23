/**
 * Interactive HTML keeps what it shows (words, numbers, colors, lists) in one data block:
 *   <script type="application/json" id="data">{ … }</script>
 * which its script reads. The editor makes a form from it, Ask AI and the deck builder rewrite it, and the code stays.
 */
export type WidgetValue = string | number | boolean | null | WidgetValue[] | { [key: string]: WidgetValue };
export type WidgetDataObject = { [key: string]: WidgetValue };

const BLOCK = /(<script\b(?=[^>]*\bid=["']data["'])(?=[^>]*application\/json)[^>]*>)([\s\S]*?)(<\/script>)/i;

export function readWidgetData(html: string): WidgetDataObject | null {
  const m = BLOCK.exec(html);
  if (!m) return null;
  try {
    const v = JSON.parse(m[2]) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as WidgetDataObject) : null;
  } catch {
    return null;
  }
}

/** The document with other data (`html` unchanged when it has no data block). */
export function writeWidgetData(html: string, data: WidgetDataObject): string {
  const json = JSON.stringify(data, null, 1).replace(/</g, '\\u003c');
  return html.replace(BLOCK, (_m, open: string, _old: string, close: string) => `${open}${json}${close}`);
}

export const isHexColor = (v: unknown): v is `#${string}` => typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v.trim());

/** Keys that hold money: never written by the deck builder. */
export const isPriceKey = (key: string) => /price|cost|setup|annual|monthly|yearly|fee|amount/i.test(key);

/**
 * `next` in the shape of `now`: same keys, same kinds of values (a code that reads them must not break). Lists may get
 * longer or shorter when `lists` is on; an item copies the shape of the item at its place (or the last one).
 */
export function fitWidgetData(now: WidgetValue, next: unknown, lists = true): WidgetValue {
  if (Array.isArray(now)) {
    if (!Array.isArray(next) || !next.length || !now.length) return now;
    const list = lists ? next.slice(0, Math.max(now.length * 2, 12)) : now.map((v, i) => next[i] ?? v);
    return list.map((v, i) => fitWidgetData(now[Math.min(i, now.length - 1)], v, lists));
  }
  if (now && typeof now === 'object') {
    if (!next || typeof next !== 'object' || Array.isArray(next)) return now;
    const n = next as Record<string, unknown>;
    return Object.fromEntries(Object.entries(now).map(([k, v]) => [k, k in n ? fitWidgetData(v, n[k], lists) : v]));
  }
  if (typeof now === 'string') {
    if (typeof next !== 'string' && typeof next !== 'number') return now;
    const s = String(next).slice(0, 2000);
    return isHexColor(now) && !isHexColor(s) ? now : s;
  }
  if (typeof now === 'number') return typeof next === 'number' && Number.isFinite(next) ? next : now;
  if (typeof now === 'boolean') return typeof next === 'boolean' ? next : now;
  return now;
}

/** Every string (or number) in the data, replaced by `fn`'s answer. `key` = its field name (list items: the list's). */
export function mapWidgetData(node: WidgetValue, fn: (v: string | number, key: string) => string | number, key = ''): WidgetValue {
  if (Array.isArray(node)) return node.map((v) => mapWidgetData(v, fn, key));
  if (node && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, mapWidgetData(v, fn, k)]));
  return typeof node === 'string' || typeof node === 'number' ? fn(node, key) : node;
}
