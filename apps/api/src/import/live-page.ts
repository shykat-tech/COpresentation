/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The working parts of an imported HTML deck (sliders, canvases, tabs, calculators) go on working: the file itself runs
 * in a frame on the slide and shows only that part. Three functions that run in the page, each self-contained:
 * `partRuntime` is written into the stored file, `recordParts` and `probeParts` find the parts during the import.
 */

/**
 * First script of the stored file. Told by the frame's name which part to show (`{"coLive": LiveShow}`), it brings that
 * slide up, hides everything else and keeps it that way; without a name it does nothing.
 */
export function partRuntime() {
  let cfg: any;
  try {
    cfg = JSON.parse(window.name).coLive;
  } catch {
    /* opened on its own */
  }
  if (!cfg) return;
  const w = window as any;
  // A sandboxed frame has no storage; scripts that use it would stop there.
  for (const k of ['localStorage', 'sessionStorage']) {
    try {
      w[k].getItem('co');
    } catch {
      const m = new Map<string, string>();
      const mem = {
        getItem: (n: string) => (m.has(String(n)) ? m.get(String(n)) : null),
        setItem: (n: string, v: string) => void m.set(String(n), String(v)),
        removeItem: (n: string) => void m.delete(String(n)),
        clear: () => m.clear(),
        key: (i: number) => [...m.keys()][i] ?? null,
        get length() {
          return m.size;
        },
      };
      try {
        Object.defineProperty(window, k, { value: mem, configurable: true });
      } catch {
        /* then it stays without */
      }
    }
  }
  const post = (m: any) => window.parent !== window && window.parent.postMessage(m, '*');
  // The presenter's keys drive the presentation, not the file inside it.
  const NAV = ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', ' ', 'Home', 'End', 'Escape'];
  window.addEventListener(
    'keydown',
    (e) => {
      if (!e.isTrusted) return;
      const t = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName) || t?.isContentEditable) return;
      if (e.key === ' ' && (t?.tagName === 'BUTTON' || t?.getAttribute?.('role') === 'button')) return;
      if (!NAV.includes(e.key)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      post({ type: 'co-key', key: e.key, shiftKey: e.shiftKey });
    },
    true,
  );

  const css = (el: Element) => getComputedStyle(el);
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  /** "#id/2/0": child places from the nearest element with an id, or from <body>. */
  const find = (path: string): HTMLElement | null => {
    const [head, ...rest] = path.split('/');
    let el: Element | null = head ? document.getElementById(head.slice(1)) : document.body;
    for (const n of rest) el = el?.children[Number(n)] ?? null;
    return el as HTMLElement | null;
  };
  let slides: (HTMLElement | null)[] = [];
  const at = cfg.at as number;
  const on = cfg.on as { classes: string[]; style: string; display: string };
  const visible = (el: Element | null) => {
    if (!el) return false;
    const cs = css(el);
    if (cs.display === 'none' || (cs.visibility !== 'visible' && !el.hasAttribute('data-co-anc')) || Number(cs.opacity) < 0.05) return false;
    const r = el.getBoundingClientRect();
    return r.right > innerWidth * 0.3 && r.left < innerWidth * 0.7 && r.bottom > innerHeight * 0.3 && r.top < innerHeight * 0.7;
  };
  /** The class of the open slide says it at once; without one, what is on screen. */
  const current = () => {
    if (on.classes.length) {
      const i = slides.findIndex((s) => !!s && on.classes.every((c) => s.classList.contains(c)));
      if (i >= 0) return i;
    }
    return slides.findIndex(visible);
  };
  const press = () => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39, which: 39, bubbles: true, cancelable: true } as any));
  const force = () => {
    slides.forEach((s, i) => {
      if (!s) return;
      for (const c of on.classes) s.classList.toggle(c, i === at);
    });
    const s = slides[at];
    if (!s) return;
    s.removeAttribute('hidden');
    s.removeAttribute('inert');
    if (visible(s)) return;
    if (on.style && /display|opacity|transform|visibility/.test(on.style)) s.setAttribute('style', on.style);
    if (visible(s)) return;
    for (const p of [s, s.parentElement]) {
      if (!p || p === document.body) continue;
      if (css(p).display === 'none') p.style.setProperty('display', p === s ? on.display : 'block', 'important');
      p.style.setProperty('visibility', 'visible', 'important');
      p.style.setProperty('opacity', '1', 'important');
    }
    if (!visible(s)) s.style.setProperty('transform', 'none', 'important');
  };
  /** Go to the slide the way a presenter would, so what it starts on arrival starts; by hand when that fails. */
  const seek = async () => {
    if (cfg.mode !== 'toggle') return;
    const seen = new Set<number>();
    for (let still = 0, n = 0; n < 200 && still < 5; n++) {
      const now = current();
      if (now === at) return;
      if (now < 0 || now > at || (seen.has(now) && !still)) break;
      seen.add(now);
      press();
      for (let t = 0; t < 12 && current() === now; t++) await wait(16);
      still = current() === now ? still + 1 : 0;
    }
    force();
  };
  const place = () => {
    const s = slides[at] as HTMLElement | null;
    const doc = document.documentElement;
    if (cfg.mode === 'scroll') s?.scrollIntoView({ block: 'start', inline: 'start', behavior: 'instant' as ScrollBehavior });
    else if (cfg.mode === 'long') window.scrollTo(0, 0);
    if (s && cfg.tall && css(s).overflowY !== 'visible') {
      s.style.setProperty('overflow', 'visible', 'important');
      s.style.setProperty('height', `${cfg.tall}px`, 'important');
      s.style.setProperty('max-height', 'none', 'important');
    }
    if (cfg.camera && doc.style.transform !== cfg.camera) {
      doc.style.transformOrigin = '0 0';
      doc.style.minHeight = '100vh';
      doc.style.transform = cfg.camera;
    }
  };

  let shown: HTMLElement[] = [];
  /** Everything but the part (and what holds it) is hidden, not removed: its scripts may still use it. */
  const isolate = () => {
    const targets = (cfg.targets as string[]).map(find).filter(Boolean) as HTMLElement[];
    if (!targets.length) return;
    document.querySelectorAll('[data-co-out],[data-co-anc],[data-co-only]').forEach((e) => ['out', 'anc', 'only'].forEach((k) => e.removeAttribute(`data-co-${k}`)));
    for (const t of targets)
      for (let p = t.parentElement; p; p = p.parentElement) {
        p.setAttribute('data-co-anc', '');
        for (const c of Array.from(p.children)) if (c.tagName !== 'HEAD' && !targets.some((x) => c.contains(x))) c.setAttribute('data-co-out', '');
      }
    targets.forEach((t) => t.setAttribute('data-co-only', ''));
    shown = targets;
  };
  /** Parts that wait for an entrance that doesn't come here. */
  const reveal = () => {
    const slide = slides[at] ?? document.body;
    for (const t of shown)
      for (let p: HTMLElement | null = t; p && p !== slide.parentElement; p = p.parentElement)
        if (Number(css(p).opacity) < 0.05) for (const [k, v] of [['transition', 'none'], ['opacity', '1'], ['visibility', 'visible'], ['transform', 'none'], ['translate', 'none'], ['filter', 'none']]) p.style.setProperty(k, v, 'important');
  };

  const start = async () => {
    const sheet = document.createElement('style');
    sheet.textContent = `
      [data-co-out], [data-co-out] * { visibility: hidden !important; pointer-events: none !important; }
      [data-co-anc] { visibility: hidden !important; }
      [data-co-only] { visibility: visible !important; }
      html[data-co-anc], [data-co-anc] > body { background: none !important; }
      [data-co-anc]::before, [data-co-anc]::after { visibility: hidden !important; }
      ::-webkit-scrollbar { display: none !important; }
      html { scrollbar-width: none !important; scroll-behavior: auto !important; }
      * { scroll-snap-type: none !important; }`;
    document.head.append(sheet);
    const quick = document.createElement('style');
    quick.textContent = '*, *::before, *::after { transition-duration: 0s !important; transition-delay: 0s !important; }';
    document.head.append(quick);
    slides = (cfg.slides as string[]).map(find);
    await seek();
    quick.remove();
    place();
    if (cfg.targets?.length) isolate();
    await wait(500);
    place();
    reveal();
    await wait(80);
    w.__coPart.ready = true;
    post({ type: 'co-ready' });
    // Timers, swipes and buttons of the file may move it on: back to this slide. Parts drawn anew are shown again.
    setInterval(() => {
      if (w.__coPart.hold) return;
      if (cfg.mode === 'toggle' && current() !== at) force();
      if (cfg.mode === 'scroll' ? !visible(slides[at]) : cfg.mode === 'long' && (window.scrollX || window.scrollY)) place();
      if (shown.some((t) => !t.isConnected)) isolate();
    }, 400);
  };
  w.__coPart = { ready: false, hold: false, current, force, place, slide: () => slides[at] ?? document.body, only: (targets: string[]) => ((cfg.targets = targets), isolate(), reveal()) };
  const go = () => {
    // The file's own scripts may build the slides on load; a slow picture isn't waited for.
    let gone = false;
    const once = () => {
      if (gone) return;
      gone = true;
      setTimeout(() => void start(), 60);
    };
    if (document.readyState === 'complete') return once();
    window.addEventListener('load', once);
    setTimeout(once, 5000);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
  else go();
}

/** During the import, before the file's own scripts: remembers what listens to the mouse, and names elements by place. */
export function recordParts() {
  const w = window as any;
  if (w.__coParts) return;
  const heard = new WeakMap<EventTarget, Set<string>>();
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: any[]) {
    if (/^(click|dblclick|input|change|pointer|mouse|touch|wheel|drag)/.test(type) && this) {
      if (!heard.has(this)) heard.set(this, new Set());
      heard.get(this)!.add(type);
    }
    return (add as any).call(this, type, ...rest);
  };
  const kids = (p: Element) => Array.from(p.children).filter((c) => c.tagName !== 'CO-P');
  const path = (el: Element): string => {
    const out: number[] = [];
    let e: Element = el;
    while (e !== document.body && !(e.id && !e.id.includes('/') && document.querySelectorAll(`#${CSS.escape(e.id)}`).length === 1)) {
      const p = e.parentElement;
      if (!p) return '';
      out.unshift(kids(p).indexOf(e));
      e = p;
    }
    return [e === document.body ? '' : `#${e.id}`, ...out].join('/');
  };
  const find = (at: string): Element | null => {
    const [head, ...rest] = at.split('/');
    let el: Element | null = head ? document.getElementById(head.slice(1)) : document.body;
    for (const n of rest) el = el ? (kids(el)[Number(n)] ?? null) : null;
    return el;
  };
  const MEDIA = 'canvas,video,iframe,object,embed,model-viewer';
  const FIELD = 'input:not([type="hidden"]),select,textarea,[contenteditable="true"]';
  const PRESS = 'button,summary,[role="button"],[role="tab"],[role="switch"],[role="slider"],[role="checkbox"],[role="radio"],[role="option"],[onclick],[onmousemove],[oninput]';
  const HANDLERS = ['onclick', 'onpointerdown', 'onpointermove', 'onmousedown', 'onmouseover', 'onmousemove', 'onmouseenter', 'oninput', 'onchange', 'ontouchstart'];
  /** What on this slide may be used: pictures drawn by scripts, fields, buttons, anything that listens. */
  const candidates = (scope: Element, range?: { top: number; bottom: number }) => {
    const out: { el: Element; kind: 'media' | 'field' | 'press' | 'area' }[] = [];
    for (const el of Array.from(scope.querySelectorAll('*'))) {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.right < 1 || r.left > innerWidth - 1) continue;
      const mid = r.top + r.height / 2;
      if (range ? mid < range.top || mid > range.bottom : r.bottom < 1 || r.top > innerHeight - 1) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility !== 'visible' || cs.display === 'none') continue;
      const types = heard.get(el);
      const own = HANDLERS.some((h) => typeof (el as any)[h] === 'function');
      if (el.matches(MEDIA)) out.push({ el, kind: 'media' });
      else if (el.matches(FIELD)) out.push({ el, kind: 'field' });
      else if (el.matches(PRESS)) out.push({ el, kind: 'press' });
      else if ((types?.size || own) && !el.closest('button,a[href^="http"]')) out.push({ el, kind: 'area' });
      else if (cs.cursor === 'pointer' && getComputedStyle(el.parentElement ?? el).cursor !== 'pointer' && !el.closest('a[href^="http"],a[href^="mailto"],a[href^="tel"],button,label')) out.push({ el, kind: 'press' });
      if (out.length >= 48) break;
    }
    return out;
  };
  w.__coParts = { path, find, candidates, heard };
}

/**
 * Uses everything on the slide once and watches what changes: a control and what it changes are one part. Buttons that
 * only leave the slide, or change nothing, stay ordinary texts and shapes.
 */
export async function probeParts(range: { top: number; bottom: number } | undefined): Promise<{ targets: string[]; name: string; media: boolean }[]> {
  const w = window as any;
  const part = w.__coPart;
  const { path, candidates, heard } = w.__coParts as { path: (e: Element) => string; candidates: (s: Element, r?: unknown) => { el: Element; kind: string }[]; heard: WeakMap<EventTarget, Set<string>> };
  const root = part.slide() as HTMLElement;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const area = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.width * r.height;
  };
  w.open = () => null;
  w.print = () => undefined;
  window.addEventListener('submit', (e) => e.preventDefault(), true);
  window.addEventListener('click', (e) => (e.target as Element)?.closest?.('a[href]') && e.preventDefault(), true);

  let log: Element[] = [];
  const watch = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'attributes' && (m.target as Element).getAttribute(m.attributeName!) === m.oldValue) continue;
      const el = m.target.nodeType === 1 ? (m.target as Element) : m.target.parentElement;
      if (el) log.push(el);
    }
  });
  watch.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true, attributeOldValue: true });
  await wait(350);
  /** Moves by itself: no answer to what is pressed. */
  const restless = new Set(log);
  const list = candidates(root, range);
  const canvases = list.filter((c) => c.el.tagName === 'CANVAS').map((c) => c.el);

  const fire = (el: Element, types: string[]) => {
    const r = el.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width * 0.62, clientY: r.top + r.height * 0.5, button: 0 };
    for (const t of types) {
      const E = t.startsWith('pointer') ? PointerEvent : MouseEvent;
      el.dispatchEvent(new E(t, { ...init, bubbles: !/enter$|leave$/.test(t), ...(t.startsWith('pointer') ? { pointerId: 1, isPrimary: true, pointerType: 'mouse' } : {}) } as any));
    }
  };
  const HOVER = ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'pointermove', 'mousemove'];
  const PRESS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'];
  const use = (c: { el: Element; kind: string }) => {
    const el = c.el as any;
    if (c.kind === 'field') {
      const setTo = (v: any, key = 'value') => {
        const own = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), key);
        if (own?.set) own.set.call(el, v);
        else el[key] = v;
      };
      if (el.tagName === 'SELECT') el.selectedIndex = (el.selectedIndex + 1) % Math.max(1, el.options.length);
      else if (el.type === 'checkbox' || el.type === 'radio') return el.click();
      else if (el.type === 'range' || el.type === 'number') {
        const [lo, hi] = [Number(el.min || 0), Number(el.max || 100)];
        setTo(String(Number(el.value) > (lo + hi) / 2 ? lo : hi));
      } else if (el.type === 'color') setTo('#3366cc');
      else if (el.tagName !== 'INPUT' || /^(text|search|email|tel|url|)$/.test(el.type)) setTo('Test');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if (c.kind === 'press') return fire(el, [...HOVER, ...PRESS]);
    // Something bigger that listens for its children: two of them are tried.
    const inner = Array.from(el.querySelectorAll('*')).filter((k: any) => area(k) > 60 && !k.children.length && !k.closest('button')) as Element[];
    const spots = inner.length ? [inner[Math.floor(inner.length / 3)], inner[Math.floor((inner.length * 2) / 3)]] : [el];
    for (const s of spots) fire(s, [...HOVER, ...PRESS]);
  };

  const home = part.current();
  const parts: { members: Set<Element>; media: boolean }[] = [];
  for (const c of list) {
    if (!c.el.isConnected) continue;
    if (c.kind === 'media') {
      if (area(c.el) > 500) parts.push({ members: new Set([c.el]), media: true });
      continue;
    }
    watch.takeRecords();
    log = [];
    part.hold = true;
    try {
      use(c);
    } catch {
      /* its own mistake */
    }
    await wait(45);
    const changed = [...new Set(log)];
    // It went to another slide: that is the deck's business, not a part of this one.
    if (part.current() !== home) {
      part.force();
      part.place();
      await wait(60);
      part.hold = false;
      continue;
    }
    part.hold = false;
    const hit = changed.filter((e) => e !== root && e !== document.body && root.contains(e) && !restless.has(e) && e.isConnected);
    if (c.kind === 'field') parts.push({ members: new Set([c.el, ...hit]), media: false });
    else if (hit.length) parts.push({ members: new Set([c.el, ...hit]), media: false });
    if (!hit.length && c.kind !== 'area' && canvases.length && c.el.matches('button,input,select,[role]')) {
      // Drawn on a canvas, a change leaves no trace in the page: the closest canvas is what it draws on.
      const mid = (e: Element) => ((r) => [r.left + r.width / 2, r.top + r.height / 2])(e.getBoundingClientRect());
      const [x, y] = mid(c.el);
      const near = canvases.map((e) => ({ e, d: Math.hypot(mid(e)[0] - x, mid(e)[1] - y) })).sort((a, b) => a.d - b.d)[0].e;
      if (c.kind === 'field') parts[parts.length - 1].members.add(near);
      else if (heard.get(c.el)?.size || typeof (c.el as any).onclick === 'function') parts.push({ members: new Set([c.el, near]), media: false });
    }
  }
  watch.disconnect();

  const common = (els: Element[]) => {
    let a: Element = els[0];
    while (!els.every((e) => a.contains(e))) a = a.parentElement!;
    return a;
  };
  /** Parts that share elements, or lie in one another, are one. */
  let groups = parts.flatMap((p) => {
    // Trying one control may have drawn another anew.
    const members = new Set([...p.members].filter((m) => root.contains(m)));
    return members.size ? [{ ...p, members, top: common([...members]) }] : [];
  });
  for (let again = true; again; ) {
    again = false;
    outer: for (let i = 0; i < groups.length; i++)
      for (let k = i + 1; k < groups.length; k++) {
        const [a, b] = [groups[i], groups[k]];
        const share = [...a.members].some((m) => [...b.members].some((n) => m === n || m.contains(n) || n.contains(m)));
        if (!share && !(a.top !== root && b.top !== root && (a.top.contains(b.top) || b.top.contains(a.top)))) continue;
        const members = new Set([...a.members, ...b.members]);
        groups[i] = { members, media: a.media && b.media, top: common([...members]) };
        groups.splice(k, 1);
        again = true;
        break outer;
      }
  }
  // A demo and its "Play" switch lie in one box, though pressing the one shows nothing on the other at once.
  const foreignHeading = (el: Element, members: Element[]) => Array.from(el.querySelectorAll('h1,h2')).some((h) => !members.some((m) => m.contains(h) || h.contains(m)));
  for (let i = 0; i < groups.length; i++)
    for (let k = i + 1; k < groups.length; k++) {
      const members = new Set([...groups[i].members, ...groups[k].members]);
      const top = common([...members]);
      if (top === root || foreignHeading(top, [...members]) || area(top) > area(root) * 0.85) continue;
      groups[i] = { members, media: groups[i].media && groups[k].media, top };
      groups.splice(k, 1);
      k = i;
    }
  /** As little as possible: the slide's headings and the texts beside a part stay ordinary, editable texts. */
  const refine = (el: Element, members: Element[]): Element[] => {
    if (members.includes(el) && el !== root) return [el];
    const kids = Array.from(el.children).filter((k) => members.some((m) => k.contains(m)));
    const foreign = el === root || foreignHeading(el, members);
    return foreign && kids.length ? kids.flatMap((k) => refine(k, members)) : [el];
  };
  // Every frame runs the whole file: a slide with many small parts gets them in one.
  if (groups.length > 4) {
    const small = groups.filter((g) => !g.media);
    if (small.length > 1) {
      const members = new Set(small.flatMap((g) => [...g.members]));
      groups = [...groups.filter((g) => g.media), { members, media: false, top: common([...members]) }];
    }
    groups = groups.sort((a, b) => area(b.top) - area(a.top)).slice(0, 4);
  }
  return groups.map((g) => {
    const els = refine(g.top, [...g.members]);
    const named = els.map((e) => e.getAttribute('aria-label') || e.querySelector('h2,h3,h4,legend,caption')?.textContent || '').find((t) => t.trim());
    return { targets: els.map(path).filter(Boolean), name: (named ?? '').replace(/\s+/g, ' ').trim().slice(0, 60), media: g.media };
  });
}

/** The file with the runtime as its first script. */
export function withRuntime(html: string): string {
  const boot = `<script data-co-part>(${partRuntime.toString()})()</script>`;
  const at = /<head[^>]*>/i.exec(html) ?? /<html[^>]*>/i.exec(html) ?? /<!doctype[^>]*>/i.exec(html);
  return at ? html.slice(0, at.index + at[0].length) + boot + html.slice(at.index + at[0].length) : boot + html;
}
