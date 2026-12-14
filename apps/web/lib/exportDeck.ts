import { visibleSlides, type Deck } from '@pm-deck/shared';

/** Keys whose values are internal to COdesign and never go to a client. */
const INTERNAL_KEYS = new Set(['addedBy', 'refId']);

/** Deck as the client sees it: shown slides only, no research, brief or internal notes. */
function clientCopy(deck: Deck): Deck {
  const copy = structuredClone(deck) as Deck & Record<string, unknown>;
  delete copy.research;
  delete copy.brief;
  copy.createdBy = 'COdesign';
  copy.slides = visibleSlides(copy);
  const scrub = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(scrub);
    else if (node && typeof node === 'object') {
      const o = node as Record<string, unknown>;
      for (const k of Object.keys(o)) {
        if (INTERNAL_KEYS.has(k)) delete o[k];
        else scrub(o[k]);
      }
    }
  };
  copy.slides.forEach((s) => scrub(s.content));
  return copy;
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** Replace every http(s) image (src fields and the client logo) with an inline data URL. */
async function inlineImages(deck: Deck): Promise<{ inlined: number; missed: string[] }> {
  const slots: { obj: Record<string, unknown>; key: string; url: string }[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === 'object') {
      const o = node as Record<string, unknown>;
      for (const [k, v] of Object.entries(o)) {
        if ((k === 'src' || k === 'logo') && typeof v === 'string' && /^https?:\/\//.test(v)) slots.push({ obj: o, key: k, url: v });
        else walk(v);
      }
    }
  };
  walk(deck.slides);
  walk(deck.client);

  const cache = new Map<string, Promise<string | null>>();
  const load = (url: string) => {
    if (!cache.has(url)) {
      cache.set(
        url,
        fetch(url, { mode: 'cors' })
          .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
          .then(toDataUrl)
          .catch(() => null),
      );
    }
    return cache.get(url)!;
  };
  const missed = new Set<string>();
  let inlined = 0;
  await Promise.all(
    slots.map(async (s) => {
      const data = await load(s.url);
      if (data) {
        s.obj[s.key] = data;
        inlined++;
      } else missed.add(s.url);
    }),
  );
  return { inlined, missed: [...missed] };
}

/** Text that is safe inside a <script> element. */
const scriptSafe = (text: string) => text.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export interface ExportResult {
  blob: Blob;
  fileName: string;
  slides: number;
  /** Images that could not be packed in; the file loads them from the web instead. */
  missed: string[];
}

/** One self-contained HTML file that presents the deck offline. */
export async function exportDeckHtml(deck: Deck): Promise<ExportResult> {
  const res = await fetch('/player/bundle');
  if (!res.ok) throw new Error('Could not build the deck player.');
  const player = (await res.json()) as { js: string; css: string };
  const data = clientCopy(deck);
  const { missed } = await inlineImages(data);
  const title = `${data.title} · COdesign`;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0a0a0b">
<title>${escapeHtml(title)}</title>
<style>html,body{margin:0;background:#000}</style>
<style>${player.css.replace(/<\/style/gi, '<\\/style')}</style>
</head>
<body>
<div id="root"></div>
<noscript><p style="color:#fff;font-family:system-ui;padding:24px">This presentation needs JavaScript. Open it in Chrome, Edge, Safari or Firefox.</p></noscript>
<script type="application/json" id="deck-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<script>${scriptSafe(player.js)}</script>
</body>
</html>`;
  const slug = data.client.name.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'deck';
  return {
    blob: new Blob([html], { type: 'text/html' }),
    fileName: `${slug}-COdesign.html`,
    slides: data.slides.length,
    missed,
  };
}
