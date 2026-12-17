import { DECO_KEY, fontById, sceneOf, visibleSlides, type Deck, type DeviceScene, type FontDef } from '@pm-deck/shared';

/** Keys whose values are internal to COdesign and never go to a client. */
const INTERNAL_KEYS = new Set(['addedBy', 'refId']);

/** Deck as the client sees it: shown slides only, no research, brief or internal notes. */
function clientCopy(deck: Deck): Deck {
  const copy = structuredClone(deck) as Deck & Record<string, unknown>;
  delete copy.research;
  delete copy.brief;
  copy.createdBy = 'COdesign';
  copy.slides = visibleSlides(copy);
  // Only the custom HTML scenes the shown slides use.
  if (copy.theme.scenes?.length) {
    const used = new Set(copy.slides.map((s) => (s.scene?.preset === 'custom' ? s.scene.custom : undefined)));
    copy.theme = { ...copy.theme, scenes: copy.theme.scenes.filter((sc) => used.has(sc.id)) };
  }
  const scrub = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(scrub);
    else if (node && typeof node === 'object') {
      const o = node as Record<string, unknown>;
      for (const k of Object.keys(o)) {
        const v = o[k] as { kind?: unknown; hidden?: unknown } | null;
        // Switched-off elements don't show; their content doesn't travel either.
        if (INTERNAL_KEYS.has(k) || (v && typeof v === 'object' && typeof v.kind === 'string' && v.hidden)) delete o[k];
        else scrub(o[k]);
      }
      // …same for switched-off elements in lists (free elements, steps).
      for (const k of Object.keys(o)) {
        const v = o[k];
        if (Array.isArray(v))
          o[k] = v.filter(
            (x) =>
              !(
                x &&
                typeof x === 'object' &&
                typeof (x as { kind?: unknown }).kind === 'string' &&
                (x as { hidden?: unknown }).hidden
              ),
          );
      }
    }
  };
  copy.slides.forEach((s) => {
    // Template decorations (logo, rules, footer…) stay as stored: a switched-off one must stay off,
    // and leaving it out would bring back its default. They hold no internal notes.
    const { [DECO_KEY]: deco, ...rest } = s.content;
    scrub(rest);
    s.content = deco === undefined ? rest : { ...rest, [DECO_KEY]: deco };
  });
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

/** Fonts the player bundle already carries (player/fonts.css). */
const BUNDLED_FONTS = new Set(['poppins', 'inter-tight']);

/** Library fonts the deck uses: deck fonts (theme.fonts) and per-text fonts. */
function usedFonts(deck: Deck): FontDef[] {
  const ids = new Set<string>([deck.theme.fonts?.display, deck.theme.fonts?.body].filter((x): x is string => !!x));
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === 'object') {
      const o = node as Record<string, unknown>;
      const font = (o.style as { font?: unknown } | undefined)?.font;
      if (typeof o.kind === 'string' && typeof font === 'string') ids.add(font);
      Object.values(o).forEach(walk);
    }
  };
  walk(deck.slides);
  return [...ids].filter((id) => !BUNDLED_FONTS.has(id)).flatMap((id) => fontById(id) ?? []);
}

/**
 * @font-face CSS for the deck's library fonts, files inlined: taken from the app's own loaded stylesheets
 * (latin subset only, like player/fonts.css), so the client file needs no font CDN.
 */
async function inlineFonts(deck: Deck): Promise<string> {
  const fonts = usedFonts(deck);
  if (!fonts.length) return '';
  const names = new Set(fonts.map((f) => f.family.split(',')[0].trim().replace(/^['"]|['"]$/g, '')));
  const faces: { rule: CSSFontFaceRule; base: string }[] = [];
  const collect = (rules: CSSRuleList, base: string) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSFontFaceRule) {
        const family = rule.style.getPropertyValue('font-family').trim().replace(/^['"]|['"]$/g, '');
        const range = rule.style.getPropertyValue('unicode-range').toUpperCase();
        // Latin subset: the range that starts at U+0000 (or no range at all).
        if (names.has(family) && (!range || /^U\+0+-0*FF\b/.test(range))) faces.push({ rule, base });
      } else if ('cssRules' in rule && (rule as CSSGroupingRule).cssRules) collect((rule as CSSGroupingRule).cssRules, base);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      collect(sheet.cssRules, sheet.href ?? location.href);
    } catch {
      /* cross-origin sheet */
    }
  }
  const css = await Promise.all(
    faces.map(async ({ rule, base }) => {
      const m = /url\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(rule.style.getPropertyValue('src'));
      if (!m) return '';
      try {
        const res = await fetch(new URL(m[1], base));
        if (!res.ok) return '';
        const data = await toDataUrl(await res.blob());
        const st = rule.style;
        return `@font-face{font-family:${st.getPropertyValue('font-family')};font-style:${st.getPropertyValue('font-style') || 'normal'};font-weight:${st.getPropertyValue('font-weight') || '400'};font-display:swap;src:url(${data}) format('woff2');}`;
      } catch {
        return '';
      }
    }),
  );
  return css.join('\n');
}

/** Photo device scenes the deck's pictures use, as data URLs keyed by scene id (window.__MOCKUPS in the player). */
async function inlineScenes(deck: Deck): Promise<Record<string, string>> {
  const used = new Map<string, DeviceScene>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === 'object') {
      const o = node as Record<string, unknown>;
      // Built-in scenes and pictures' own copies of library mockups.
      const sc = typeof o.frame === 'string' ? sceneOf(o.frame, o.mockup as DeviceScene | undefined) : undefined;
      if (sc) used.set(sc.id, sc);
      Object.values(o).forEach(walk);
    }
  };
  walk(deck.slides);
  const out: Record<string, string> = {};
  await Promise.all(
    [...used.values()].map(async (sc) => {
      try {
        const res = await fetch(sc.src);
        if (res.ok) out[sc.id] = await toDataUrl(await res.blob());
      } catch {
        /* the file then shows the picture without its scene photo */
      }
    }),
  );
  return out;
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
  const [{ missed }, fontCss, scenes] = await Promise.all([inlineImages(data), inlineFonts(data), inlineScenes(data)]);
  const title = `${data.title} · COdesign`;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0a0a0b">
<title>${escapeHtml(title)}</title>
<style>html,body{margin:0;background:#000}</style>
<style>${player.css.replace(/<\/style/gi, '<\\/style')}</style>${fontCss ? `\n<style>${fontCss}</style>` : ''}
</head>
<body>
<div id="root"></div>
<noscript><p style="color:#fff;font-family:system-ui;padding:24px">This presentation needs JavaScript. Open it in Chrome, Edge, Safari or Firefox.</p></noscript>
<script type="application/json" id="deck-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
${Object.keys(scenes).length ? `<script>window.__MOCKUPS=${JSON.stringify(scenes).replace(/</g, '\\u003c')}</script>\n` : ''}<script>${scriptSafe(player.js)}</script>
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
