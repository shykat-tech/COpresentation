/**
 * Fonts for interactive HTML (WidgetElement). A widget runs in a sandboxed frame with an opaque origin, so it can't
 * load the app's font files itself (they'd be cross-origin) and nothing may come from a font CDN. The page reads its
 * own @font-face rules (the library fonts, or the client file's inlined ones), fetches the files a widget names, and
 * hands them over as bytes; the widget's boot script adds them with the FontFace API.
 */

export interface WidgetFace {
  family: string;
  data: ArrayBuffer;
  desc: FontFaceDescriptors;
}

const files = new Map<string, Promise<ArrayBuffer | null>>();

function fetchFile(url: string): Promise<ArrayBuffer | null> {
  let p = files.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null);
    files.set(url, p);
  }
  return p;
}

const unquote = (s: string) => s.trim().replace(/^['"]|['"]$/g, '');

/** The page's font faces (latin subset) whose family the widget's HTML mentions, as the bytes the frame needs. */
export async function widgetFaces(html: string): Promise<WidgetFace[]> {
  const found: { family: string; url: string; desc: FontFaceDescriptors }[] = [];
  const collect = (rules: CSSRuleList, base: string) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSFontFaceRule) {
        const st = rule.style;
        const family = unquote(st.getPropertyValue('font-family'));
        // '@fontsource-variable' families end in " Variable"; widgets name the plain family.
        const plain = family.replace(/ Variable$/, '');
        if (!html.includes(plain)) continue;
        const range = st.getPropertyValue('unicode-range').toUpperCase();
        if (range && !/^U\+0+-0*FF\b/.test(range)) continue;
        const m = /url\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(st.getPropertyValue('src'));
        if (!m) continue;
        const desc: FontFaceDescriptors = {
          weight: st.getPropertyValue('font-weight') || 'normal',
          style: st.getPropertyValue('font-style') || 'normal',
        };
        const stretch = st.getPropertyValue('font-stretch');
        if (stretch) desc.stretch = stretch;
        const url = new URL(m[1], base).href;
        found.push({ family: plain, url, desc });
        if (plain !== family) found.push({ family, url, desc });
      } else if ('cssRules' in rule && (rule as CSSGroupingRule).cssRules) {
        collect((rule as CSSGroupingRule).cssRules, base);
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      collect(sheet.cssRules, sheet.href ?? location.href);
    } catch {
      /* cross-origin sheet */
    }
  }
  const faces = await Promise.all(
    found.map(async (f) => {
      const data = await fetchFile(f.url);
      return data ? { family: f.family, data, desc: f.desc } : null;
    }),
  );
  return faces.filter((f): f is WidgetFace => !!f);
}
