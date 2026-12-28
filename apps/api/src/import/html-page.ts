/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Runs inside the page of an imported HTML file (page.evaluate): finds its slides, shows them one by one and reads
 * each as positioned elements. Must stay self-contained: nothing from outside this function exists in the page.
 */
export function installReader(view: { width: number; height: number }) {
  const W = view.width;
  const H = view.height;
  const w = window as any;
  if (w.__co) return;
  const r2 = (n: number) => Math.round(n * 100) / 100;

  const sheet = document.createElement('style');
  sheet.textContent = `
    [data-co-b]::before, [data-co-a]::after { content: none !important; }
    [data-co-out], [data-co-out] * { visibility: hidden !important; }
    [data-co-anc] { background: none !important; border-color: transparent !important; box-shadow: none !important; outline-color: transparent !important; }
    [data-co-anc]:not([data-co-keep])::before, [data-co-anc]:not([data-co-keep])::after { visibility: hidden !important; }
    [data-co-mute] { -webkit-text-fill-color: transparent !important; -webkit-text-stroke-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; caret-color: transparent !important; }
    [data-co-mute]::marker { color: transparent !important; }
    [data-co-full] { -webkit-text-fill-color: currentcolor !important; }
    html[data-co-iso] { background: none !important; }
    html[data-co-still] [data-co-live], html[data-co-still] [data-co-live] * { visibility: hidden !important; }
    ::-webkit-scrollbar { display: none !important; }
    html { scrollbar-width: none !important; scroll-behavior: auto !important; }
    * { scroll-snap-type: none !important; }`;
  document.head.append(sheet);

  // ---------- colors ----------
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const seen = new Map<string, { r: number; g: number; b: number; a: number }>();
  const rgba = (c: string) => {
    let v = seen.get(c);
    if (!v) {
      g.clearRect(0, 0, 1, 1);
      g.fillStyle = '#000';
      g.fillStyle = c;
      g.fillRect(0, 0, 1, 1);
      const d = g.getImageData(0, 0, 1, 1).data;
      seen.set(c, (v = { r: d[0], g: d[1], b: d[2], a: d[3] / 255 }));
    }
    return v;
  };
  const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, '0');
  const color = (c: string) => {
    const v = rgba(c);
    if (v.a < 0.02) return '';
    return `#${hex2(v.r)}${hex2(v.g)}${hex2(v.b)}${v.a > 0.98 ? '' : hex2(v.a * 255)}`;
  };
  const stops = (image: string) => (image.match(/(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^()]*\)|#[0-9a-f]{3,8}/gi) ?? []).map(rgba);
  /** Letters that fade out towards the end of a gradient: ours do the same. */
  const fades = (image: string) => {
    const list = stops(image);
    return list.length > 1 && !/^(?:repeating-|radial|conic)/.test(image) && list[0].a > 0.9 && list[list.length - 1].a < 0.85;
  };
  /** The colors named in a gradient, averaged: a gradient text becomes a text in one color. */
  const gradientColor = (image: string) => {
    const list = fades(image) ? stops(image).slice(0, 1) : stops(image).filter((c) => c.a > 0.3);
    if (!list.length) return '';
    const mean = (k: 'r' | 'g' | 'b') => hex2(list.reduce((n, c) => n + c[k], 0) / list.length);
    return `#${mean('r')}${mean('g')}${mean('b')}`;
  };

  const css = (el: Element) => getComputedStyle(el);
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'LINK', 'META', 'HEAD', 'TITLE', 'BR', 'WBR', 'SOURCE', 'TRACK', 'AUDIO', 'DATALIST']);
  const REPLACED = new Set(['IMG', 'CANVAS', 'VIDEO', 'IFRAME', 'OBJECT', 'EMBED', 'INPUT', 'SELECT', 'TEXTAREA', 'PROGRESS', 'METER', 'PICTURE', 'MATH', 'svg', 'MODEL-VIEWER']);
  const LIVE = new Set(['CANVAS', 'VIDEO', 'IFRAME', 'INPUT', 'SELECT', 'TEXTAREA', 'OBJECT', 'EMBED', 'MODEL-VIEWER']);
  const box = (r: { left: number; top: number; width: number; height: number }) => ({ x: r2(r.left), y: r2(r.top), w: r2(r.width), h: r2(r.height) });

  // ---------- finding the slides ----------
  let slides: HTMLElement[] = [];
  let mode: 'toggle' | 'scroll' | 'keys' | 'long' = 'long';
  let shownClasses: string[] = [];
  let shownStyle = '';
  let shownDisplay = 'block';

  const onScreen = (el: Element) => {
    const cs = css(el);
    if (cs.display === 'none' || cs.visibility !== 'visible' || Number(cs.opacity) < 0.05) return false;
    const r = el.getBoundingClientRect();
    return r.right > W * 0.3 && r.left < W * 0.7 && r.bottom > H * 0.3 && r.top < H * 0.7;
  };
  const isBig = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.width >= W * 0.5 && r.height >= H * 0.5;
  };
  const NAMED = /(^|[\s_-])(slides?|page|screen|frame|scene|step|panel|swiper-slide|s)([\s_-]?\d*)($|[\s_-])/i;
  const HOLDER = /slides|deck|swiper-wrapper|reveal|presentation|carousel|pages|stage/i;

  function detect() {
    const best = { list: [] as HTMLElement[], score: 0, mode: 'long' as typeof mode };
    const parents = [document.body, ...Array.from(document.body.querySelectorAll('*'))].filter((p) => p.children.length >= 2 && !p.closest('svg'));
    for (const parent of parents) {
      const groups = new Map<string, HTMLElement[]>();
      for (const k of Array.from(parent.children) as HTMLElement[]) {
        if (SKIP.has(k.tagName) || k.tagName === 'svg' || k.tagName === 'NAV' || k.tagName === 'DIALOG') continue;
        const name = k.classList.length ? [...k.classList].sort((a, b) => Number(NAMED.test(b)) - Number(NAMED.test(a)))[0] : '';
        for (const key of new Set([k.tagName, k.tagName + '.' + (NAMED.test(name) ? name : '')])) groups.set(key, [...(groups.get(key) ?? []), k]);
      }
      for (const list of groups.values()) {
        if (list.length < 2) continue;
        const named = list.filter((k) => NAMED.test(k.className?.toString?.() ?? '') || k.hasAttribute('data-slide') || /slide/i.test(k.id)).length >= list.length * 0.8;
        const held = HOLDER.test(`${parent.className} ${parent.id} ${parent.tagName}`);
        const big = list.filter((k) => css(k).display !== 'none' && isBig(k));
        const off = list.filter((k) => css(k).display === 'none' || css(k).visibility === 'hidden' || Number(css(k).opacity) < 0.05);
        if (!big.length || new Set([...big, ...off]).size < list.length * 0.8) continue;
        const rects = big.map((k) => k.getBoundingClientRect());
        const same = rects.every((r) => Math.abs(r.height - rects[0].height) < 8 && Math.abs(r.width - rects[0].width) < 8);
        const wide = rects[0].width / rects[0].height;
        // Shown one at a time: all but one (or two, mid-change) are hidden, or they lie on top of each other.
        const stacked = list.length > 2 && same && rects.filter((r) => Math.abs(r.left - rects[0].left) < 4 && Math.abs(r.top - rects[0].top) < 4).length === big.length && big.length > 1;
        const toggles = off.length >= Math.max(1, list.length - 2) || (off.length >= 1 && stacked) || stacked;
        // One after another (scroll or side by side): every one a screen of its own.
        const tall = rects.filter((r) => r.height >= H * 0.9 && r.height <= H * 1.35).length;
        const rows = !toggles && ((same && wide > 1.2 && wide < 2.2) || (tall >= list.length * 0.8 && (named || held || list.length >= 5)));
        if (!toggles && !rows) continue;
        if (list.length === 2 && !named && !held) continue;
        const score = list.length * (named ? 2 : 1) * (held ? 1.5 : 1);
        if (score > best.score && !best.list.some((b) => b.contains(parent) && best.list.length > 2)) Object.assign(best, { list, score, mode: toggles ? 'toggle' : 'scroll' });
      }
    }
    // A slide that only holds slides (reveal.js columns).
    slides = best.list.flatMap((k) => {
      const kids = Array.from(k.children).filter((c) => c.tagName === k.tagName && c.tagName === 'SECTION') as HTMLElement[];
      return kids.length > 1 && kids.length === k.children.length ? kids : [k];
    });
    mode = best.mode;
    if (mode === 'toggle') {
      const now = slides.find((k) => css(k).display !== 'none' && onScreen(k)) ?? slides[0];
      const others = slides.filter((k) => k !== now);
      shownClasses = [...now.classList].filter((c) => others.filter((o) => o.classList.contains(c)).length <= others.length * 0.34 && !/\d/.test(c));
      shownStyle = now.getAttribute('style') ?? '';
      shownDisplay = css(now).display === 'none' ? 'block' : css(now).display;
    }
    if (slides.length < 2) {
      slides = [];
      mode = document.documentElement.scrollHeight <= H * 1.15 ? 'keys' : 'long';
    }
    return { mode, count: slides.length };
  }

  /** What the page says now: changes when a deck moves on. */
  const signature = () => {
    let n = 0;
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
    let out = '';
    while (walk.nextNode() && n < 3000) {
      const el = walk.currentNode as Element;
      n++;
      if (SKIP.has(el.tagName)) continue;
      const own = Array.from(el.childNodes).filter((c) => c.nodeType === 3 && c.textContent!.trim()).map((c) => c.textContent!.trim()).join(' ');
      if (own && onScreenText(el)) out += own + '|';
    }
    return out;
  };
  const onScreenText = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (!r.width || r.right < 1 || r.left > W - 1 || r.bottom < 1 || r.top > H - 1) return false;
    return (el as any).checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true;
  };

  const isShown = (i: number) => onScreen(slides[i]) && isBig(slides[i]);

  /** Bring slide `i` up without its own controls: like the one shown at the start. */
  function force(i: number) {
    slides.forEach((s, k) => {
      if (k === i) {
        for (const c of shownClasses) s.classList.add(c);
        s.removeAttribute('hidden');
        s.removeAttribute('inert');
      } else {
        for (const c of shownClasses) s.classList.remove(c);
      }
    });
    const s = slides[i];
    if (isShown(i)) return;
    if (shownStyle && s.getAttribute('style') !== shownStyle && /display|opacity|transform|visibility/.test(shownStyle)) s.setAttribute('style', shownStyle);
    if (isShown(i)) return;
    for (const p of [s, s.parentElement]) {
      if (!p || p === document.body) continue;
      if (css(p).display === 'none') p.style.setProperty('display', p === s ? shownDisplay : 'block', 'important');
      p.style.setProperty('visibility', 'visible', 'important');
      p.style.setProperty('opacity', '1', 'important');
    }
    if (!isShown(i)) s.style.setProperty('transform', 'none', 'important');
  }

  const root = () => (cur >= 0 ? slides[cur] : document.body);
  let cur = -1;

  /** Animations at their end, looping ones held; parts that wait to be revealed are shown. */
  function settle() {
    for (const a of document.getAnimations?.() ?? []) {
      try {
        const t = a.effect?.getComputedTiming();
        if (t && t.iterations === Infinity) a.pause();
        else a.finish();
      } catch {
        a.cancel();
      }
    }
    const scope = root();
    for (const el of Array.from(scope.querySelectorAll<HTMLElement>('*'))) {
      if (el.closest('svg') && el.tagName !== 'svg') continue;
      const cs = css(el);
      if (cs.display === 'none') continue;
      const name = `${el.getAttribute('class') ?? ''} ${[...el.attributes].map((a) => a.name).join(' ')}`;
      const waits = /(^|[\s_-])(rv|reveal|fade|anim\w*|aos|fragment|appear|stagger|enter|in-?view|motion|wow|scroll\w*|hidden-?el|show)/i.test(name) || /opacity|transform|all/.test(cs.transitionProperty) && cs.transitionDuration !== '0s';
      if (Number(cs.opacity) < 0.05 && waits && !/tooltip|menu|modal|popup|dropdown|overlay|toast/i.test(name) && cs.pointerEvents !== 'none') {
        el.style.setProperty('transition', 'none', 'important');
        el.style.setProperty('opacity', '1', 'important');
        el.style.setProperty('visibility', 'visible', 'important');
        el.style.setProperty('transform', 'none', 'important');
        el.style.setProperty('translate', 'none', 'important');
        el.style.setProperty('filter', 'none', 'important');
      } else if (el.matches('.fragment')) el.classList.add('visible');
    }
  }

  // ---------- the camera ----------
  /** Move (and scale) the whole document so this rectangle fills the view, centered. */
  function camera(r: { left: number; top: number; width: number; height: number }, scale?: number) {
    const k = scale ?? Math.min(W / r.width, H / r.height);
    const doc = document.documentElement;
    doc.style.transformOrigin = '0 0';
    const at = doc.getBoundingClientRect();
    const dx = (W - r.width * k) / 2 - (r.left - at.left) * k - at.left;
    const dy = (H - r.height * k) / 2 - (r.top - at.top) * k - at.top;
    doc.style.minHeight = '100vh';
    doc.style.transform = `translate(${dx}px, ${dy}px) scale(${k})`;
  }
  const cameraOff = () => {
    document.documentElement.style.transform = '';
    document.documentElement.style.minHeight = '';
  };

  function frame() {
    const s = root();
    if (mode === 'scroll') s.scrollIntoView({ block: 'start', inline: 'start', behavior: 'instant' as ScrollBehavior });
    const r = s.getBoundingClientRect();
    const fits = Math.abs(r.left) < 1.5 && Math.abs(r.top) < 1.5 && Math.abs(r.width - W) < 3 && Math.abs(r.height - H) < 3;
    // Content that runs past its slide counts: the slide is made smaller until all of it shows.
    const over = cur >= 0 && css(s).overflowY !== 'visible' ? Math.max(0, s.scrollHeight - s.clientHeight) : 0;
    if (over > 8 && over < H) {
      s.style.setProperty('overflow', 'visible', 'important');
      s.style.setProperty('height', `${s.scrollHeight}px`, 'important');
      s.style.setProperty('max-height', 'none', 'important');
    }
    if (!fits || over > 8) camera(s.getBoundingClientRect());
    return box(s.getBoundingClientRect());
  }

  // ---------- ::before / ::after as real elements ----------
  function unpseudo(scope: Element) {
    const list = [scope, ...Array.from(scope.querySelectorAll('*'))].filter((el) => !(el instanceof SVGElement) && !SKIP.has(el.tagName) && !REPLACED.has(el.tagName));
    let left = 160;
    for (const el of list) {
      if (el.tagName === 'CO-P' || css(el).display === 'none') continue;
      for (const [which, mark] of [['::before', 'data-co-b'], ['::after', 'data-co-a']] as const) {
        if (el.hasAttribute(mark)) continue;
        const ps = getComputedStyle(el, which);
        const m = /^"((?:[^"\\]|\\.)*)"$/.exec(ps.content);
        if (!m || ps.display === 'none' || !left) continue;
        left--;
        const near = [el, ...Array.from(el.children), el.nextElementSibling].filter(Boolean) as Element[];
        const before = near.map((n) => n.getBoundingClientRect());
        const p = document.createElement('co-p');
        let text = '';
        for (let i = 0; i < ps.length; i++) if (ps[i] !== 'content') text += `${ps[i]}:${ps.getPropertyValue(ps[i])};`;
        p.style.cssText = text + 'transition:none;animation:none';
        p.textContent = m[1].replace(/\\([0-9a-f]{1,6}) ?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, '$1');
        el.setAttribute(mark, '');
        if (which === '::before') el.prepend(p);
        else el.append(p);
        const moved = near.some((n, i) => {
          const a = n.getBoundingClientRect();
          return Math.abs(a.left - before[i].left) > 0.6 || Math.abs(a.top - before[i].top) > 0.6 || Math.abs(a.width - before[i].width) > 0.6 || Math.abs(a.height - before[i].height) > 0.6;
        });
        if (moved) {
          p.remove();
          el.removeAttribute(mark);
        }
      }
    }
  }

  // ---------- reading one page ----------
  type Mat = [number, number, number, number];
  type Clip = { l: number; t: number; r: number; b: number; round: number };
  type Key = [number, number][];
  interface State {
    sc: Key;
    layer: Key;
    opacity: number;
    clip: Clip;
    mat: Mat;
    fx: boolean;
    link?: string;
  }
  const mul = (m: Mat, n: Mat): Mat => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3]];
  const matOf = (cs: CSSStyleDeclaration): Mat | null => {
    let m: Mat = [1, 0, 0, 1];
    if (cs.rotate && cs.rotate !== 'none') {
      const a = /^(-?[\d.]+)deg$/.exec(cs.rotate);
      if (!a) return null;
      const t = (parseFloat(a[1]) * Math.PI) / 180;
      m = mul(m, [Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t)]);
    }
    if (cs.scale && cs.scale !== 'none') {
      const [x, y = x] = cs.scale.split(' ').map(Number);
      m = mul(m, [x, 0, 0, y]);
    }
    if (cs.transform && cs.transform !== 'none') {
      const d = new DOMMatrix(cs.transform);
      // Flat in the end (translate3d and friends) is fine; real depth isn't something a slide element can do.
      if (Math.abs(d.m13) + Math.abs(d.m23) + Math.abs(d.m31) + Math.abs(d.m32) > 0.01 || Math.abs(d.m14) + Math.abs(d.m24) + Math.abs(d.m34) > 0.00001) return null;
      m = mul(m, [d.a, d.b, d.c, d.d]);
    }
    const zoom = parseFloat((cs as any).zoom);
    if (zoom && zoom !== 1) m = mul(m, [zoom, 0, 0, zoom]);
    return m;
  };
  const before = (a: Key, b: Key) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (!a[i]) return -1;
      if (!b[i]) return 1;
      if (a[i][0] !== b[i][0]) return a[i][0] - b[i][0];
      if (a[i][1] !== b[i][1]) return a[i][1] - b[i][1];
    }
    return 0;
  };

  let targets: Element[] = [];

  /** Logos and names that stay on screen above every slide (a fixed header), not the deck's own controls. */
  function extras(): Element[] {
    if (cur < 0) return [];
    const out: Element[] = [];
    const go = (el: Element) => {
      if (SKIP.has(el.tagName) || slides.some((s) => s === el) || out.length > 8) return;
      const cs = css(el);
      if (cs.display === 'none' || cs.visibility !== 'visible' || Number(cs.opacity) < 0.05) return;
      const holds = slides.some((s) => el.contains(s));
      const r = el.getBoundingClientRect();
      if (!holds) {
        const control = 'button,input,select,nav,[role="button"],[onclick],progress,kbd,[contenteditable]';
        const words = el.textContent?.trim() ?? '';
        const shown = r.width > 4 && r.height > 4 && r.right > 0 && r.left < W && r.bottom > 0 && r.top < H;
        if (!shown || r.height > H * 0.2 || el.matches(control) || /nav|control|progress|pager|counter|hint|toolbar|menu|toast|page-?num/i.test(`${el.className?.toString?.()} ${el.id}`)) return;
        if (!el.querySelector(control)) {
          if (/^\d+\s*(\/|of|–|-)?\s*\d*$/.test(words) || cs.pointerEvents === 'auto' && cs.cursor === 'pointer' && !el.closest('a')) return;
          if (words || el.querySelector('img,svg') || /^(IMG|svg)$/.test(el.tagName)) out.push(el);
          return;
        }
      }
      Array.from(el.children).forEach(go);
    };
    go(document.body);
    return out;
  }

  /** `parts`: elements that go on working, by part; they are photographed as they are, not taken apart. */
  function collect(range?: { top: number; bottom: number }, parts: string[][] = []) {
    const scope = root();
    document.querySelectorAll('[data-co-live]').forEach((e) => e.removeAttribute('data-co-live'));
    const partOf = new Map<Element, number>();
    parts.forEach((list, i) => list.forEach((p) => ((el) => el && (partOf.set(el, i), el.setAttribute('data-co-live', '')))(w.__coParts?.find(p))));
    document.querySelectorAll('[data-co-mute],[data-co-full]').forEach((e) => (e.removeAttribute('data-co-mute'), e.removeAttribute('data-co-full')));
    /** Texts that became elements: hidden while the rest is photographed (marked at the end: it changes their color). */
    const mute = new Set<Element>();
    targets = [];
    unpseudo(scope);
    const limit = range ?? { top: 0, bottom: H };
    const items: { key: Key; item: any }[] = [];
    const full: Element[] = [];
    let order = 0;
    let live = false;
    const add = (key: Key, item: any) => items.push({ key, item });
    const inside = (b: { x: number; y: number; w: number; h: number }) => {
      const mid = b.y + b.h / 2;
      return b.x < W - 1 && b.x + b.w > 1 && b.y < limit.bottom - 1 && b.y + b.h > limit.top + 1 && (!range || (mid >= limit.top && mid <= limit.bottom) || b.h > (limit.bottom - limit.top) * 0.6);
    };
    const picture = (el: Element, m: 'own' | 'whole', key: Key, st: State, cs: CSSStyleDeclaration, part?: number) => {
      let r = { l: 0, t: 0, r: 0, b: 0 };
      const b = el.getBoundingClientRect();
      r = { l: b.left, t: b.top, r: b.right, b: b.bottom };
      const grow = (q: DOMRect) => {
        if (!q.width && !q.height) return;
        r = { l: Math.min(r.l, q.left), t: Math.min(r.t, q.top), r: Math.max(r.r, q.right), b: Math.max(r.b, q.bottom) };
      };
      if (m === 'whole' && cs.overflow === 'visible') el.querySelectorAll('*').forEach((k) => !(k instanceof SVGDefsElement) && !k.closest('defs,clipPath,mask,symbol,pattern,marker') && grow(k.getBoundingClientRect()));
      let e = el instanceof SVGElement ? 4 : 0;
      if (cs.boxShadow !== 'none') for (const s of cs.boxShadow.split(/,(?![^(]*\))/)) {
        if (/inset/.test(s)) continue;
        const n = (s.replace(/\w+\([^)]*\)|#\w+/g, '').match(/-?[\d.]+px/g) ?? []).map(parseFloat);
        e = Math.max(e, Math.max(Math.abs(n[0] ?? 0), Math.abs(n[1] ?? 0)) + (n[2] ?? 0) + Math.max(0, n[3] ?? 0));
      }
      if (cs.outlineStyle !== 'none') e = Math.max(e, parseFloat(cs.outlineWidth) + Math.max(0, parseFloat(cs.outlineOffset) || 0));
      const blur = /(?:blur|drop-shadow)\(.*?([\d.]+)px\)/.exec(cs.filter);
      if (blur) e = Math.max(e, parseFloat(blur[1]) * 3 + 10);
      e *= Math.hypot(st.mat[0], st.mat[1]);
      const c = { l: Math.max(0, st.clip.l, Math.floor(r.l - e)), t: Math.max(limit.top, st.clip.t, Math.floor(r.t - e)), r: Math.min(W, st.clip.r, Math.ceil(r.r + e)), b: Math.min(limit.bottom, st.clip.b, Math.ceil(r.b + e)) };
      if (c.r - c.l < 1.5 || c.b - c.t < 1.5) return;
      const at = box({ left: c.l, top: c.t, width: c.r - c.l, height: c.b - c.t });
      if (!inside(at)) return;
      targets.push(el);
      if (m === 'whole' && !(el instanceof SVGElement)) full.push(el);
      add(key, { kind: 'picture', alt: (el.getAttribute('alt') || el.getAttribute('aria-label') || el.querySelector?.('title')?.textContent || '').trim().slice(0, 120), shot: { id: targets.length - 1, mode: m }, box: at, ...(part === undefined ? {} : { live: part }), ...(st.link ? { link: st.link } : {}) });
    };

    // ---- the element's own box ----
    const paint = (el: Element, cs: CSSStyleDeclaration, key: Key, st: State) => {
      const b = el.getBoundingClientRect();
      if (b.width < 0.4 || b.height < 0.4) return;
      const sides = ['Top', 'Right', 'Bottom', 'Left'] as const;
      const c = cs as any;
      const k = Math.hypot(st.mat[0], st.mat[1]);
      const bw = sides.map((s) => (/none|hidden/.test(c[`border${s}Style`]) || !color(c[`border${s}Color`]) ? 0 : parseFloat(c[`border${s}Width`]) * k || 0));
      const bc = sides.map((s) => color(c[`border${s}Color`]));
      const clipped = /text/.test((cs as any).webkitBackgroundClip ?? '') || /text/.test(cs.backgroundClip);
      const fill = clipped ? '' : color(cs.backgroundColor);
      const image = !clipped && cs.backgroundImage !== 'none';
      const shadow = cs.boxShadow !== 'none' && (cs.boxShadow.match(/rgba?\([^)]*\)|#\w+/g) ?? ['#000']).some((x) => rgba(x).a > 0.02);
      const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 && !!color(cs.outlineColor);
      if (!fill && !image && !shadow && !outline && !bw.some(Boolean)) return;
      const radii = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((s) => c[`border${s}Radius`] as string);
      const rad = parseFloat(radii[0]) || 0;
      const all = bw.every((x) => x > 0);
      const evenBorder = all && bw.every((x) => Math.abs(x - bw[0]) < 0.1) && bc.every((x) => x === bc[0]);
      const plainLines = sides.every((s, i) => !bw[i] || c[`border${s}Style`] === 'solid');
      const turned = Math.abs(st.mat[1]) > 0.004 || st.mat[0] < 0 || st.mat[3] < 0;
      const cl = st.clip;
      const cut = b.left < cl.l - 0.6 || b.top < cl.t - 0.6 || b.right > cl.r + 0.6 || b.bottom > cl.b + 0.6;
      const corner = cl.round > 2 && (Math.abs(b.left - cl.l) < cl.round || Math.abs(b.right - cl.r) < cl.round) && (Math.abs(b.top - cl.t) < cl.round || Math.abs(b.bottom - cl.b) < cl.round);
      const simple =
        !image && !shadow && !outline && !st.fx && !turned && plainLines && !corner && radii.every((x) => x === radii[0]) && !/ /.test(radii[0]) &&
        (rad === 0 || ((evenBorder || !bw.some(Boolean)) && !cut)) && cs.backdropFilter !== 'x';
      if (!simple) return picture(el, 'own', key, st, cs);
      const l = Math.max(b.left, cl.l, rad ? -1e6 : 0);
      const t = Math.max(b.top, cl.t, rad ? -1e6 : limit.top);
      const r = Math.min(b.right, cl.r, rad ? 1e6 : W);
      const bo = Math.min(b.bottom, cl.b, rad ? 1e6 : limit.bottom);
      const put = (q: { left: number; top: number; width: number; height: number }, props: any) => {
        const at = box(q);
        if (q.width <= 0 || q.height <= 0 || !inside(at)) return;
        add(key, { kind: 'shape', shape: 'rect', ...props, box: at, ...(st.opacity < 0.98 ? { opacity: r2(st.opacity) } : {}), ...(st.link ? { link: st.link } : {}) });
      };
      const whole = { left: l, top: t, width: r - l, height: bo - t };
      const pct = /%$/.test(radii[0]);
      const px = pct ? (rad / 100) * Math.min(b.width, b.height) : rad * k;
      const full = px >= Math.min(b.width, b.height) / 2 - 1 && rad > 0;
      const shape = full ? (Math.abs(b.width - b.height) < 2 || pct ? 'circle' : 'pill') : 'rect';
      if (evenBorder) put(whole, { shape, fill, stroke: bc[0], strokeW: r2(bw[0]), ...(px && !full ? { radius: r2(px) } : {}) });
      else {
        if (fill) put(whole, { shape, fill, ...(px && !full ? { radius: r2(px) } : {}) });
        if (bw[0]) put({ left: l, top: b.top, width: r - l, height: bw[0] }, { fill: bc[0] });
        if (bw[2]) put({ left: l, top: b.bottom - bw[2], width: r - l, height: bw[2] }, { fill: bc[2] });
        if (bw[3]) put({ left: b.left, top: t, width: bw[3], height: bo - t }, { fill: bc[3] });
        if (bw[1]) put({ left: b.right - bw[1], top: t, width: bw[1], height: bo - t }, { fill: bc[1] });
      }
    };
    const paints = (cs: CSSStyleDeclaration) =>
      !!color(cs.backgroundColor) || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none' ||
      (['Top', 'Right', 'Bottom', 'Left'] as const).some((s) => (cs as any)[`border${s}Style`] !== 'none' && parseFloat((cs as any)[`border${s}Width`]) > 0 && color((cs as any)[`border${s}Color`]));

    /** Inline all the way down: words and their formatting, nothing with a box of its own. */
    const inline = (n: Node): boolean => {
      if (n.nodeType === 3) return true;
      if (n.nodeType !== 1) return true;
      const el = n as Element;
      if (el.tagName === 'BR' || el.tagName === 'WBR') return true;
      if (SKIP.has(el.tagName)) return true;
      if (REPLACED.has(el.tagName) || el instanceof SVGElement) return false;
      const cs = css(el);
      if (cs.display === 'none') return true;
      if (cs.position === 'absolute' || cs.position === 'fixed' || cs.float !== 'none') return false;
      if (cs.display !== 'inline' && !(cs.display === 'inline-block' && el.getBoundingClientRect().height < parseFloat(cs.fontSize) * 2 && cs.transform === 'none' && !el.children.length)) return false;
      const clipText = /text/.test((cs as any).webkitBackgroundClip ?? '');
      if (!clipText && paints(cs)) {
        const flat = cs.backgroundImage === 'none' && cs.boxShadow === 'none' && !['Top', 'Right', 'Bottom', 'Left'].some((s) => (cs as any)[`border${s}Style`] !== 'none' && parseFloat((cs as any)[`border${s}Width`]) > 0);
        if (!flat || parseFloat(cs.borderTopLeftRadius) > 3 || parseFloat(cs.paddingLeft) > 6) return false;
      }
      return Array.from(el.childNodes).every(inline);
    };
    const hasWords = (n: Node) => !!n.textContent?.trim() && !(n.nodeType === 1 && SKIP.has((n as Element).tagName)) && n.nodeType !== 8;
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    /** One run of words. */
    const text = (nodes: Node[], host: Element, alone: boolean, st: State, key: Key) => {
      const hcs = css(host);
      const parts: { node: Text; cs: CSSStyleDeclaration; el: Element; n: number }[] = [];
      for (const n of nodes) {
        const walk = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
        let t: Node | null = n.nodeType === 3 ? n : walk.nextNode();
        while (t) {
          const el = t.parentElement!;
          if (t.textContent!.trim() && !SKIP.has(el.tagName) && css(el).display !== 'none' && css(el).visibility === 'visible') parts.push({ node: t as Text, cs: css(el), el, n: t.textContent!.trim().length });
          t = n.nodeType === 3 ? null : walk.nextNode();
        }
      }
      if (!parts.length) return;
      const lead = parts.reduce((a, b) => (b.n > a.n ? b : a));
      const cs = lead.cs;
      const k = Math.hypot(st.mat[0], st.mat[1]);
      const size = parseFloat(cs.fontSize) * k;
      if (size < 2) return;
      let fading = false;
      const inkOf = (s: CSSStyleDeclaration, el: Element) => {
        const fill = (s as any).webkitTextFillColor as string;
        const c = color(fill || s.color);
        if (c && rgba(fill || s.color).a > 0.05) return c;
        for (let p: Element | null = el; p; p = p.parentElement) {
          const pc = css(p);
          if (/text/.test((pc as any).webkitBackgroundClip ?? '') || /text/.test(pc.backgroundClip)) {
            if (el === lead.el) fading = fades(pc.backgroundImage);
            return gradientColor(pc.backgroundImage) || color(pc.backgroundColor);
          }
          if (p === host) break;
        }
        return '';
      };
      const strokeW = parseFloat((cs as any).webkitTextStrokeWidth) || 0;
      const strokeC = strokeW ? color((cs as any).webkitTextStrokeColor) : '';
      let main = inkOf(cs, lead.el);
      const hollow = !main && !!strokeC;
      if (hollow) main = strokeC;
      if (!main) return;

      // Words, line by line, as the browser broke them.
      const range = document.createRange();
      const caps = cs.textTransform;
      const cased = (s: string) => (caps === 'lowercase' ? s.toLowerCase() : caps === 'capitalize' ? s.replace(/(^|[\s(“"'-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : s);
      const keep = /^pre/.test(hcs.whiteSpace) || /preserve/.test((hcs as any).whiteSpaceCollapse ?? '');
      const lines: { text: string; top: number; bottom: number; left: number; right: number }[] = [];
      let value = '';
      let rich = '';
      let formatted = false;
      let hard = false;
      const weight = Number(cs.fontWeight);
      const read = (n: Node) => {
        if (n.nodeType === 3) {
          const el = n.parentElement!;
          const s = css(el);
          if (s.visibility !== 'visible') return;
          const raw = n.textContent!;
          const words = raw.split(/(\s+)/);
          let at = 0;
          let out = '';
          for (const word of words) {
            const from = at;
            at += word.length;
            if (!word) continue;
            if (/^\s+$/.test(word)) {
              if (keep && word.includes('\n')) (out += '\n'), (hard = true);
              else if (value + out && !/\s$/.test(value + out)) out += ' ';
              if (lines.length && !/\s$/.test(lines[lines.length - 1].text)) lines[lines.length - 1].text += ' ';
              continue;
            }
            range.setStart(n, from);
            range.setEnd(n, at);
            // A long word (or text without spaces) may itself run over lines.
            const rects = Array.from(range.getClientRects()).filter((q) => q.width > 0);
            const q = rects[0];
            if (q) {
              const last = lines[lines.length - 1];
              const mid = (q.top + q.bottom) / 2;
              if (!last || mid > last.bottom - 1 || hard || q.left < last.left - 2) lines.push({ text: word, top: q.top, bottom: q.bottom, left: q.left, right: rects[rects.length - 1].right });
              else Object.assign(last, { text: last.text + word, right: Math.max(last.right, q.right), top: Math.min(last.top, q.top), bottom: Math.max(last.bottom, q.bottom) });
              hard = false;
            }
            out += cased(word);
          }
          let html = esc(out);
          if (out.trim()) {
            const ink = inkOf(s, el);
            const span: string[] = [];
            if (ink && ink !== main && !hollow) span.push(`color:${ink.slice(0, 7)}`);
            if (el !== host && s.display.startsWith('inline') && color(s.backgroundColor) && !/text/.test((s as any).webkitBackgroundClip ?? '')) span.push(`background:${color(s.backgroundColor).slice(0, 7)}`);
            if (span.length) (html = `<span style="${span.join(';')}">${html}</span>`), (formatted = true);
            if (Number(s.fontWeight) >= 600 && weight < 600) (html = `<b>${html}</b>`), (formatted = true);
            if (s.fontStyle === 'italic' && cs.fontStyle !== 'italic') (html = `<i>${html}</i>`), (formatted = true);
            const deco = (() => {
              for (let p: Element | null = el; p; p = p.parentElement) {
                const d = css(p).textDecorationLine;
                if (d && d !== 'none') return d;
                if (p === host) break;
              }
              return '';
            })();
            if (/underline/.test(deco)) (html = `<u>${html}</u>`), (formatted = true);
            if (/line-through/.test(deco)) (html = `<s>${html}</s>`), (formatted = true);
          }
          value += out;
          rich += html;
        } else if (n.nodeName === 'BR') {
          value += '\n';
          rich += '<br>';
          hard = true;
        } else if (n.nodeType === 1 && !SKIP.has(n.nodeName) && css(n as Element).display !== 'none') n.childNodes.forEach(read);
      };
      nodes.forEach(read);
      value = value.replace(/[ \t]*\n[ \t]*/g, '\n').replace(/^\s+|\s+$/g, '');
      rich = rich.replace(/ *<br> */g, '<br>').replace(/^(?:\s|<br>)+|(?:\s|<br>)+$/g, '');
      if (!value || !lines.length) return;

      const turn = (Math.atan2(st.mat[1], st.mat[0]) * 180) / Math.PI;
      const turned = Math.abs(turn) > 0.3;
      const first = lines[0];
      const single = lines.length === 1;
      let lh = parseFloat(cs.lineHeight) * k;
      if (!Number.isFinite(lh)) lh = single ? first.bottom - first.top : (lines[lines.length - 1].top - first.top) / (lines.length - 1) || first.bottom - first.top;
      // A block's own line height wins over a smaller one inside it.
      const pitch = single ? lh : (lines[lines.length - 1].top - first.top) / (lines.length - 1);
      if (!single && pitch > size * 0.6 && pitch < size * 3) lh = pitch;
      const align = hcs.textAlign === 'center' ? 'center' : /^(right|end)$/.test(hcs.textAlign) ? 'right' : undefined;
      const left = Math.min(...lines.map((l) => l.left));
      const right = Math.max(...lines.map((l) => l.right));
      const top = (first.top + first.bottom) / 2 - lh / 2;
      const c = st.clip;
      const midY = (first.top + lines[lines.length - 1].bottom) / 2;
      if (right < c.l + 1 || left > c.r - 1 || midY < c.t || midY > c.b) return;
      let at = { left, top, width: right - left, height: lh * lines.length };
      if (!turned && alone && !hcs.display.startsWith('inline')) {
        const hr = host.getBoundingClientRect();
        const pad = (p: string) => (parseFloat((hcs as any)[p]) || 0) * k;
        const cl = hr.left + pad('paddingLeft') + pad('borderLeftWidth');
        const cw = hr.width - pad('paddingLeft') - pad('paddingRight') - pad('borderLeftWidth') - pad('borderRightWidth');
        if (cl <= left + 1 && cl + cw >= right - 1) at = { ...at, left: cl, width: cw };
      }
      // Room so rounding never wraps a line.
      const spare = size * (single ? 0.4 : 0.06);
      if (at.width < right - left + spare) {
        const more = right - left + spare - at.width;
        at.width += more;
        if (align === 'center') at.left -= more / 2;
        else if (align === 'right') at.left -= more;
      }
      if (turned) {
        // The box it would have standing straight, around the same middle.
        range.setStartBefore(nodes[0]);
        range.setEndAfter(nodes[nodes.length - 1]);
        const q = range.getBoundingClientRect();
        const [co, si] = [Math.abs(Math.cos((turn * Math.PI) / 180)), Math.abs(Math.sin((turn * Math.PI) / 180))];
        const d = co * co - si * si;
        const hr = host.getBoundingClientRect();
        const normal = parseFloat(cs.lineHeight) * k || size * 1.2;
        let tw = Math.abs(d) > 0.2 ? (q.width * co - q.height * si) / d : (host as HTMLElement).offsetWidth * k;
        const th = Math.abs(d) > 0.2 ? (q.height * co - q.width * si) / d : (host as HTMLElement).offsetHeight * k;
        const one = th < size * 1.9;
        lh = normal;
        if (one) tw += size * 0.4;
        else if (hr.width > q.width) tw += size * 0.1;
        const slide = one && !align ? (size * 0.2) : 0;
        const high = one ? lh : Math.round(th / lh) * lh;
        at = { left: q.left + q.width / 2 - tw / 2 + slide * co, top: q.top + q.height / 2 - high / 2 + slide * si * Math.sign(turn), width: tw, height: high };
      }
      const place = box(at);
      if (!inside(place)) return;
      const track = (parseFloat(cs.letterSpacing) * k) / size || 0;
      parts.forEach((p) => mute.add(p.el));
      add(key, {
        kind: 'text',
        value,
        ...(formatted ? { rich } : {}),
        ...(turned ? {} : { lines: lines.map((l) => cased(l.text.trim())), ink: r2(((l) => l.right - l.left)(lines.reduce((a, b) => (b.text.trim().length > a.text.trim().length ? b : a)))) }),
        ...(/^H[1-3]$/.test(host.tagName) || host.closest('h1,h2') ? { heading: true } : {}),
        style: {
          size: r2(size),
          color: main,
          weight,
          family: cs.fontFamily,
          leading: Math.round((lh / size) * 1000) / 1000,
          ...(Math.abs(track) > 0.002 ? { tracking: Math.round(track * 1000) / 1000 } : {}),
          ...(cs.fontStyle === 'italic' ? { italic: true } : {}),
          ...(parseFloat(cs.fontStretch) && parseFloat(cs.fontStretch) !== 100 ? { stretch: parseFloat(cs.fontStretch) } : {}),
          ...(caps === 'uppercase' ? { upper: true } : {}),
          ...(align ? { align } : {}),
          ...(fading ? { gradient: true } : {}),
          ...(strokeC ? { outline: Math.round(((strokeW * k) / size) * 1000) / 1000, outlineColor: strokeC.slice(0, 7), ...(hollow ? { hollow: true } : {}) } : {}),
        },
        box: place,
        ...(turned ? { rotate: r2(turn) } : {}),
        ...(st.opacity < 0.98 ? { opacity: r2(st.opacity) } : {}),
        ...(st.link || parts[0].el.closest('a[href]') ? { link: st.link ?? linkOf(parts[0].el) } : {}),
      });
    };
    const linkOf = (el: Element) => {
      const a = el.closest('a[href]') as HTMLAnchorElement | null;
      return a && /^(https?:|mailto:|tel:)/.test(a.href) && !a.href.startsWith(location.origin) ? a.href : undefined;
    };

    // ---- tables with plain cells stay tables ----
    const table = (el: HTMLTableElement, key: Key, st: State): boolean => {
      const rows = [...el.rows];
      if (rows.length < 2 || rows.length > 24 || st.fx || Math.abs(st.mat[1]) > 0.004) return false;
      const n = rows[0].cells.length;
      if (n < 2 || n > 9) return false;
      const cells = rows.flatMap((r) => [...r.cells]);
      if (rows.some((r) => r.cells.length !== n) || cells.some((c) => c.colSpan > 1 || c.rowSpan > 1 || !Array.from(c.childNodes).every(inline))) return false;
      const k = Math.hypot(st.mat[0], st.mat[1]);
      const lookOf = (c: Element) => {
        const deep = (() => {
          let e = c;
          while (e.children.length === 1 && e.textContent!.trim() === e.children[0].textContent!.trim()) e = e.children[0];
          return e;
        })();
        const s = css(deep);
        return { color: color(s.color), weight: Number(s.fontWeight), size: parseFloat(s.fontSize), font: s.fontFamily, upper: s.textTransform === 'uppercase' };
      };
      const fillOf = (r: HTMLTableRowElement) => color(css(r.cells[0]).backgroundColor) || color(css(r).backgroundColor);
      // Every cell of a row looks the same, body rows share size and font: else its cells are read as texts.
      for (const r of rows) {
        const first = JSON.stringify(lookOf(r.cells[0]));
        if ([...r.cells].some((c) => JSON.stringify(lookOf(c)) !== first || c.children.length > 1)) return false;
      }
      const looks = rows.map((r) => lookOf(r.cells[0]));
      if (looks.some((l) => Math.abs(l.size - looks[1].size) > 0.5 || l.upper || l.font !== looks[1].font)) return false;
      const r = el.getBoundingClientRect();
      const mid = css(rows[1].cells[0]);
      const line = color(mid.borderBottomColor);
      const row = (i: number) => ({ fill: fillOf(rows[i]), color: looks[i].color, weight: looks[i].weight, h: r2(rows[i].getBoundingClientRect().height) });
      const at = box(r);
      if (!inside(at)) return true;
      cells.forEach((c) => [c, ...Array.from(c.querySelectorAll('*'))].forEach((e) => mute.add(e)));
      add(key, {
        kind: 'table',
        rows: rows.map((x) => [...x.cells].map((c) => (c.innerText ?? '').trim())),
        header: rows[0].cells[0].tagName === 'TH',
        design: {
          size: r2(looks[1].size * k),
          cols: [...rows[0].cells].map((c) => r2((c.getBoundingClientRect().width / r.width) * 100)),
          aligns: [...rows[1].cells].map((c) => (css(c).textAlign === 'center' ? 'center' : /right|end/.test(css(c).textAlign) ? 'right' : 'left')),
          pad: [r2(parseFloat(mid.paddingTop) * k), r2(parseFloat(mid.paddingLeft) * k)],
          leading: r2(parseFloat(mid.lineHeight) / parseFloat(mid.fontSize) || 1.4),
          ...(mid.verticalAlign === 'top' ? { top: true } : {}),
          border: mid.borderLeftStyle !== 'none' && parseFloat(mid.borderLeftWidth) ? color(mid.borderLeftColor) : '',
          line: mid.borderBottomStyle !== 'none' && parseFloat(mid.borderBottomWidth) ? line : '',
          head: row(0),
          rows: rows.length > 2 ? [row(1), row(2)] : [row(1)],
        },
        box: at,
      });
      return true;
    };

    // ---- walking the page ----
    const visit = (el: Element, st: State) => {
      if (SKIP.has(el.tagName) || (el.tagName === 'DIALOG' && !(el as HTMLDialogElement).open)) return;
      const cs = css(el);
      if (cs.display === 'none') return;
      if (cs.display === 'contents') return walk(el, cs, st);
      const n = ++order;
      const opacity = st.opacity * (el === scope ? 1 : Number(cs.opacity));
      if (opacity < 0.03) return;
      const own = matOf(cs);
      const placed = cs.position !== 'static';
      const context =
        (placed && cs.zIndex !== 'auto') || cs.position === 'fixed' || cs.position === 'sticky' || Number(cs.opacity) < 1 || cs.transform !== 'none' || cs.filter !== 'none' ||
        cs.isolation === 'isolate' || cs.mixBlendMode !== 'normal' || (cs.zIndex !== 'auto' && /flex|grid/.test(css(el.parentElement ?? el).display)) || (cs.translate && cs.translate !== 'none');
      const z = cs.zIndex === 'auto' ? 0 : Number(cs.zIndex) || 0;
      let { sc, layer } = st;
      let key: Key;
      if (context) (key = [...sc, [z, n]]), (sc = key), (layer = key);
      else if (placed) (key = [...sc, [0, n]]), (layer = key);
      else key = [...layer, [-0.5, n]];
      const mine: Key = context || placed ? [...key, [-1e9, 0]] : key;
      const mask = (cs as any).maskImage ?? (cs as any).webkitMaskImage;
      const next: State = {
        ...st,
        sc,
        layer,
        opacity,
        mat: own ? mul(st.mat, own) : st.mat,
        fx: st.fx || cs.filter !== 'none' || cs.clipPath !== 'none' || (!!mask && mask !== 'none') || cs.mixBlendMode !== 'normal',
        link: st.link ?? (el.tagName === 'A' ? linkOf(el) : undefined),
      };
      // Positioned out of its clipping parents: only the slide itself clips it.
      if (cs.position === 'fixed') next.clip = { l: -1e6, t: -1e6, r: 1e6, b: 1e6, round: 0 };
      if (LIVE.has(el.tagName) || (el.tagName === 'BUTTON' && el !== scope) || el.hasAttribute('onclick')) if (!partOf.has(el)) live = live || (el.tagName !== 'INPUT' || (el as HTMLInputElement).type !== 'hidden');
      const seenHere = cs.visibility === 'visible';
      const r = el.getBoundingClientRect();
      if (partOf.has(el)) return picture(el, 'whole', mine, next, cs, partOf.get(el));
      if (REPLACED.has(el.tagName) || el instanceof SVGElement) {
        if (seenHere && r.width > 0.5 && r.height > 0.5) picture(el, 'whole', mine, next, cs);
        return;
      }
      const major = el === scope || (r.width * r.height > W * H * 0.6 && !!el.textContent?.trim());
      const deep = !own || Math.abs(next.mat[0] * next.mat[2] + next.mat[1] * next.mat[3]) > 0.01 * Math.abs(next.mat[0] * next.mat[3] - next.mat[1] * next.mat[2]) || next.mat[0] * next.mat[3] - next.mat[1] * next.mat[2] < 0;
      const blurred = /blur|hue|invert|grayscale|sepia|contrast|brightness|saturate/.test(cs.filter) && el.children.length > 0;
      if (!major && seenHere && (deep || blurred || /vertical|sideways/.test(cs.writingMode))) return picture(el, 'whole', mine, next, cs);
      if (seenHere && el !== document.body) paint(el, cs, mine, next);
      if (el.tagName === 'TABLE' && seenHere && table(el as HTMLTableElement, mine, next)) return;
      if (/hidden|clip|auto|scroll/.test(cs.overflowX + cs.overflowY) && el !== scope) {
        const c = next.clip;
        next.clip = { l: Math.max(c.l, r.left), t: Math.max(c.t, r.top), r: Math.min(c.r, r.right), b: Math.min(c.b, r.bottom), round: Math.max(c.round, (parseFloat(cs.borderTopLeftRadius) || 0) * Math.hypot(next.mat[0], next.mat[1])) };
        if (next.clip.r - next.clip.l < 1 || next.clip.b - next.clip.t < 1) return;
      }
      if (cs.display === 'list-item' && cs.listStyleType !== 'none' && seenHere && cs.listStylePosition === 'outside' && el.textContent?.trim()) bullet(el, cs, next, mine);
      walk(el, cs, next);
    };

    const bullet = (el: Element, cs: CSSStyleDeclaration, st: State, key: Key) => {
      const k = Math.hypot(st.mat[0], st.mat[1]);
      const size = parseFloat(cs.fontSize) * k;
      const range = document.createRange();
      const t = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (t.nextNode() && !t.currentNode.textContent!.trim());
      if (!t.currentNode.textContent?.trim()) return;
      range.selectNodeContents(t.currentNode);
      const q = range.getClientRects()[0];
      if (!q) return;
      const mark = getComputedStyle(el, '::marker');
      const ink = color(mark.color) || color(cs.color);
      const left = el.getBoundingClientRect().left;
      if (/disc|circle|square/.test(cs.listStyleType)) {
        const d = size * 0.34;
        add(key, { kind: 'shape', shape: cs.listStyleType === 'square' ? 'rect' : 'circle', fill: cs.listStyleType === 'circle' ? '' : ink, ...(cs.listStyleType === 'circle' ? { stroke: ink, strokeW: 1 } : {}), box: box({ left: left - size * 0.95, top: (q.top + q.bottom) / 2 - d / 2 + size * 0.03, width: d, height: d }) });
      } else if (/decimal|alpha|latin|roman/.test(cs.listStyleType)) {
        const list = Array.from(el.parentElement?.children ?? []).filter((c) => c.tagName === 'LI');
        const n = list.indexOf(el) + (Number((el.parentElement as HTMLOListElement)?.start) || 1);
        const lh = parseFloat(cs.lineHeight) * k || q.height;
        const word = `${/alpha|latin/.test(cs.listStyleType) ? String.fromCharCode(96 + n) : n}.`;
        add(key, { kind: 'text', value: word, lines: [word], style: { size: r2(size), color: ink, weight: Number(mark.fontWeight) || 400, family: cs.fontFamily, leading: r2(lh / size), align: 'right' }, box: box({ left: left - size * 2.4, top: (q.top + q.bottom) / 2 - lh / 2, width: size * 2, height: lh }) });
      }
      mute.add(el);
    };

    const walk = (el: Element, cs: CSSStyleDeclaration, st: State) => {
      const kids = Array.from(el.shadowRoot?.childNodes ?? el.childNodes);
      const apart = /flex|grid/.test(cs.display);
      const runs: Node[][] = [];
      let run: Node[] = [];
      const others: Element[] = [];
      const close = () => {
        if (run.some(hasWords)) runs.push(run);
        run = [];
      };
      const seenHere = cs.visibility === 'visible';
      for (const k of kids) {
        if (k.nodeType === 3 || (k.nodeType === 1 && !apart && inline(k))) {
          run.push(k);
          if (apart) close();
        } else if (k.nodeType === 1) {
          close();
          others.push(k as Element);
        }
      }
      close();
      // Words of clearly different sizes on one line ("82%", "BDT 5,000") are texts of their own.
      const split = runs.flatMap((nodes): Node[][] => {
        const words: { node: Node; size: number; r: DOMRect }[] = [];
        for (const n of nodes) {
          const t = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
          for (let c: Node | null = n.nodeType === 3 ? n : t.nextNode(); c; c = n.nodeType === 3 ? null : t.nextNode()) {
            if (!c.textContent!.trim() || css(c.parentElement!).display === 'none') continue;
            const q = document.createRange();
            q.selectNodeContents(c);
            const rs = Array.from(q.getClientRects()).filter((x) => x.width > 0);
            if (rs.length !== 1) return [nodes];
            words.push({ node: c, size: parseFloat(css(c.parentElement!).fontSize), r: rs[0] });
          }
        }
        if (words.length < 2) return [nodes];
        const max = words.reduce((x, y) => (y.size > x.size ? y : x));
        if (max.size / Math.min(...words.map((x) => x.size)) < 1.15 || words.some((x) => x.r.bottom < max.r.top + 2 || x.r.top > max.r.bottom - 2)) return [nodes];
        const groups: { size: number; nodes: Node[] }[] = [];
        for (const x of words) {
          const last = groups[groups.length - 1];
          if (last && last.size === x.size) last.nodes.push(x.node);
          else groups.push({ size: x.size, nodes: [x.node] });
        }
        return groups.map((x) => x.nodes);
      });
      const alone = split.length === 1 && !others.some((o) => !/absolute|fixed/.test(css(o).position) && css(o).display !== 'none');
      if (seenHere || runs.some((x) => x.some((n) => n.nodeType === 1))) for (const nodes of split) text(nodes, el, alone, st, [...st.layer, [-0.4, ++order]]);
      for (const o of others) visit(o, st);
    };

    visit(scope, { sc: [], layer: [], opacity: 1, clip: { l: -1e6, t: -1e6, r: 1e6, b: 1e6, round: 0 }, mat: base(scope), fx: false });
    extras().forEach((el, i) => visit(el, { sc: [[1e6, i]], layer: [[1e6, i]], opacity: 1, clip: { l: 0, t: 0, r: W, b: H, round: 0 }, mat: base(el), fx: false }));
    items.sort((a, b) => before(a.key, b.key));
    mute.forEach((e) => e.setAttribute('data-co-mute', ''));
    full.forEach((e) => e.setAttribute('data-co-full', ''));
    const heading = scope.querySelector('h1,h2,h3,[role="heading"]');
    return {
      items: items.map((x) => x.item),
      live,
      label: (scope.getAttribute('data-title') || scope.getAttribute('aria-label') || scope.getAttribute('data-label') || heading?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
      notes: (scope.querySelector('aside.notes')?.textContent ?? '').trim().slice(0, 4000),
    };
  }
  /** Scale and turn that the slide's parents already give it. */
  const base = (el: Element): Mat => {
    let m: Mat = [1, 0, 0, 1];
    const up: Element[] = [];
    for (let p = el.parentElement; p; p = p.parentElement) up.unshift(p);
    for (const p of up) m = mul(m, matOf(css(p)) ?? [1, 0, 0, 1]);
    return m;
  };

  // ---------- photographing one part alone ----------
  function iso(what: { id: number; mode: 'own' | 'whole' } | 'behind' | 'flat' | 'still' | null) {
    document.querySelectorAll('[data-co-out],[data-co-anc],[data-co-keep]').forEach((e) => {
      e.removeAttribute('data-co-out');
      e.removeAttribute('data-co-anc');
      e.removeAttribute('data-co-keep');
    });
    const doc = document.documentElement;
    doc.removeAttribute('data-co-iso');
    doc.toggleAttribute('data-co-still', what === 'still');
    if (!what) return;
    const scope = root();
    const chain = (el: Element, also: boolean) => {
      for (let p = el.parentElement, c = el; p; c = p, p = p.parentElement) {
        for (const s of Array.from(p.children)) if (s !== c && !SKIP.has(s.tagName) && s.tagName !== 'HEAD' && (also || !behindIt(s))) s.setAttribute('data-co-out', '');
        if (also) p.setAttribute('data-co-anc', '');
      }
    };
    /** Something of the page's own that lies behind every slide (a fixed background), not its controls. */
    const behindIt = (s: Element) => {
      if (slides.some((x) => s === x || s.contains(x)) || s.textContent?.trim() || s.querySelector('button,a,input')) return false;
      const r = s.getBoundingClientRect();
      return r.width >= W * 0.8 && r.height >= H * 0.8;
    };
    if (what === 'behind') {
      if (scope === document.body) Array.from(scope.children).forEach((c) => c.setAttribute('data-co-out', ''));
      else {
        chain(scope, false);
        scope.setAttribute('data-co-out', '');
      }
      return;
    }
    if (what === 'flat' || what === 'still') {
      if (scope === document.body) return;
      const stay = extras();
      chain(scope, false);
      for (const el of stay) {
        for (let p: Element | null = el; p; p = p.parentElement) {
          if (!p.hasAttribute('data-co-out')) continue;
          p.removeAttribute('data-co-out');
          Array.from(p.children).forEach((c) => !c.contains(el) && !stay.some((x) => c.contains(x)) && c.setAttribute('data-co-out', ''));
          if (p !== el) p.setAttribute('data-co-anc', '');
        }
        el.querySelectorAll('[data-co-out]').forEach((c) => c.removeAttribute('data-co-out'));
      }
      return;
    }
    doc.setAttribute('data-co-iso', '');
    const el = targets[what.id];
    chain(el, true);
    if (what.mode === 'own') {
      for (const c of Array.from(el.children)) c.setAttribute('data-co-out', '');
      if (!el.hasAttribute('data-co-mute')) el.setAttribute('data-co-mute', '');
    }
  }

  // ---------- a long page cut into slides ----------
  function cuts() {
    cameraOff();
    window.scrollTo(0, 0);
    const total = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    const solid: [number, number][] = [];
    const starts = new Set<number>();
    const go = (el: Element) => {
      if (SKIP.has(el.tagName)) return;
      const cs = css(el);
      if (cs.display === 'none' || cs.position === 'fixed' || (cs.position === 'sticky' && el.getBoundingClientRect().height < H * 0.4)) return;
      const r = el.getBoundingClientRect();
      if (r.width > W * 0.7 && r.height > 160 && /SECTION|HEADER|FOOTER|ARTICLE|MAIN|DIV/.test(el.tagName)) starts.add(Math.round(r.top));
      if (REPLACED.has(el.tagName) || el instanceof SVGElement) {
        if (r.height > 2 && r.height < H * 0.95) solid.push([r.top, r.bottom]);
        return;
      }
      if (r.height > 2 && r.height < H * 0.85 && r.width < W * 0.98 && (color(cs.backgroundColor) || cs.borderTopStyle !== 'none' || cs.backgroundImage !== 'none')) solid.push([r.top, r.bottom]);
      if (Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim())) {
        const q = document.createRange();
        q.selectNodeContents(el);
        for (const x of Array.from(q.getClientRects())) if (x.height > 2) solid.push([x.top, x.bottom]);
      }
      Array.from(el.children).forEach(go);
    };
    go(document.body);
    solid.sort((a, b) => a[0] - b[0]);
    const free = (y: number) => !solid.some(([a, b]) => a < y - 1 && b > y + 1);
    const pages: { top: number; bottom: number }[] = [];
    let y = 0;
    while (y < total - 30 && pages.length < 60) {
      // Blank space at the start of a page isn't worth a slide's room.
      const nextInk = solid.find(([, b]) => b > y + 2);
      if (!nextInk) break;
      const end = y + H;
      if (end >= total) {
        pages.push({ top: y, bottom: total });
        break;
      }
      const sections = [...starts].filter((s) => s > y + H * 0.5 && s <= end + 2 && free(s)).sort((a, b) => b - a);
      let cut = sections[0];
      if (!cut) for (let t = end; t > y + H * 0.45; t -= 4) if (free(t)) { cut = t; break; }
      cut = Math.min(cut ?? end, total);
      pages.push({ top: y, bottom: cut });
      y = cut;
    }
    return pages.filter((p) => solid.some(([a, b]) => b > p.top + 4 && a < p.bottom - 4));
  }
  const lookAt = (p: { top: number; bottom: number }) => {
    cameraOff();
    camera({ left: 0, top: p.top, width: W, height: p.bottom - p.top }, 1);
    // Bars that stay on screen belong to the first page only.
    if (p.top > 0) document.querySelectorAll<HTMLElement>('body *').forEach((el) => css(el).position === 'fixed' && el.style.setProperty('display', 'none', 'important'));
    const top = (H - (p.bottom - p.top)) / 2;
    return { top, bottom: top + p.bottom - p.top };
  };

  /** How this slide is brought up again in a frame of its own (LiveShow without its targets). */
  function how() {
    const doc = document.documentElement;
    const s = cur >= 0 ? slides[cur] : null;
    return {
      mode: mode === 'keys' ? 'long' : mode,
      slides: slides.map((x) => w.__coParts.path(x)),
      at: Math.max(0, cur),
      on: { classes: shownClasses, style: shownStyle, display: shownDisplay },
      ...(doc.style.transform ? { camera: doc.style.transform } : {}),
      ...(s && s.style.getPropertyPriority('max-height') === 'important' ? { tall: parseFloat(s.style.height) } : {}),
    };
  }

  w.__co = {
    how,
    /** Is there anything here that may be used? */
    useful: (range?: { top: number; bottom: number }) => !!w.__coParts?.candidates(root(), range).length,
    /** Drawn in a dark color scheme: a frame around it must say so too, else the browser puts a solid sheet behind it. */
    dark: () => {
      const said = css(document.documentElement).colorScheme;
      const s = said === 'normal' ? (document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content ?? '') : said;
      return /dark/.test(s) && (!/light/.test(s) || matchMedia('(prefers-color-scheme: dark)').matches);
    },
    detect,
    signature,
    isShown,
    force,
    settle,
    frame,
    collect,
    iso,
    cuts,
    lookAt,
    cameraOff,
    go: (i: number) => (cur = i),
    /** The slide on screen (-1: none). */
    current: () => slides.findIndex((_, i) => isShown(i)),
    count: () => slides.length,
  };
}
