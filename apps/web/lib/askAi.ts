import {
  fitPage,
  flipNeutral,
  FREE_KEY,
  getAt,
  isElement,
  keepMeta,
  setAt,
  slideType,
  stripDecor,
  walkElements,
  withDecor,
  type Content,
  type Deck,
  type DeckElement,
  type Slide,
  type WidgetLook,
} from '@pm-deck/shared';
import { api } from './api';
import { widgetLook } from '@/components/deck/Widget';

/**
 * Ask AI, the parts shared by the open slide (SlideView: placeholders, glow, undo) and changes across the deck
 * (useDeckAi: any slide, open or not): what goes to Claude, and putting its answer on a slide.
 */
export type SlideAnswer = Awaited<ReturnType<typeof api.editSlide>>;
type Places = Record<string, { x: number; y: number; w: number; h: number }>;

/** A failed AI request, in words a PM can act on. */
export function aiError(e: unknown): string {
  const m = e instanceof Error ? e.message : '';
  if (!m || /failed to fetch|network/i.test(m)) return 'Couldn’t reach the server. Check your connection and try again.';
  return m;
}

// ---------- "Building…" placeholders ----------

const BUILDING = new Set<string>();
/** A placeholder's build id: only from its own first line, so a finished widget never counts as one. */
export const buildId = (el: DeckElement) => (el.kind === 'widget' ? /^<!-- building:(\w+) -->/.exec(el.html)?.[1] : undefined);
export const isStaleBuild = (el: DeckElement) => {
  const id = buildId(el);
  return !!id && !BUILDING.has(id);
};
export const startBuild = () => {
  const id = Math.random().toString(36).slice(2, 10);
  BUILDING.add(id);
  return id;
};
export const endBuild = (id: string) => void BUILDING.delete(id);

/** What a new interactive element shows while Claude builds it (in the slide's colors); `id` finds it again. */
export function buildingDoc(id: string, look: { fg: string; accent: string; body: string }): string {
  return `<!-- building:${id} --><!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;background:transparent;color:${look.fg};font:500 15px ${look.body}}
body{display:grid;place-items:center}
.b{display:grid;justify-items:center;gap:14px;padding:24px 28px;border-radius:16px;border:1px dashed color-mix(in srgb,${look.fg} 30%,transparent)}
i{width:30px;height:30px;border-radius:50%;background:conic-gradient(transparent 8%,#4c84ff,#9a5cff,#f04fa8,#ff8d47);-webkit-mask:radial-gradient(closest-side,transparent 78%,#000 82%);mask:radial-gradient(closest-side,transparent 78%,#000 82%);animation:s 1s linear infinite}
small{opacity:.6;font-size:12px}
@keyframes s{to{transform:rotate(360deg)}}
</style></head><body><div class="b"><i></i>Claude is building it…<small>about a minute</small></div></body></html>`;
}

// ---------- What Claude gets ----------

/** Elements of a slide Ask AI may change: shown, not locked, not automatic. `only` = these and what's inside them. */
export function askable(content: Content, isAdmin: boolean, only?: string[]): Record<string, DeckElement> {
  const out: Record<string, DeckElement> = {};
  walkElements(content, (el, path) => {
    if (el.hidden || (el.lock && !(el.lock === 'admin' && isAdmin))) return;
    // Automatic texts (slide number, item number, totals) aren't the AI's to rewrite.
    if (el.kind === 'text' && /^\{\w+\}$/.test(el.value.trim())) return;
    if (buildId(el)) return;
    if (only && !only.some((p) => path === p || path.startsWith(`${p}.`))) return;
    out[path] = el;
  });
  return out;
}

const slideText = (content: Content) => {
  const out: string[] = [];
  walkElements(content, (el) => void (el.kind === 'text' && el.value.trim() && out.push(el.value)));
  return out.join(' | ').slice(0, 2000);
};

/** What the AI knows about the deck besides the slide's elements. */
export const aiContext = (deck: Deck, slide?: Slide, content?: Content) => ({
  client: deck.client.name,
  industry: deck.client.industry,
  ...(slide ? { block: slide.fixed ? 'page' : slide.block, slideType: slideType(slide), slideText: slideText(content ?? slide.content) } : {}),
  research: deck.research?.summary,
  brief: deck.brief?.slice(0, 3000),
  brand: deck.theme.brand.primary,
});

export const slideSettings = (s: Slide) => ({
  surface: s.surface,
  ...(s.surface === 'custom' ? { surfaceColor: s.surfaceColor } : {}),
  accent: s.accent,
  style: s.style,
  scene: s.scene.preset,
  transition: s.transition ?? 'deck',
});

// ---------- Its answer on the slide ----------

const topZ = (c: Content) => {
  let z = 0;
  walkElements(c, (e) => void (z = Math.max(z, e.box?.z ?? 0)));
  return z;
};

/** Texts, pictures, moves and switched-off elements of an answer, put on the slide's content as it is now. */
export function applyAnswer(deck: Deck, slide: Slide, content: Content, res: SlideAnswer): { content: Content; changed: string[] } {
  let next = content;
  // A fixed page turns its own blacks and whites when its page color changes (`patched`): the answer's would turn twice.
  const turns = !!slide.fixed && !!(res.slide?.surface || res.slide?.surfaceColor);
  const changed: string[] = [];
  for (const [path, el] of Object.entries(res.elements ?? {})) {
    const cur = getAt(next, path);
    if (!isElement(cur) || cur.kind !== el.kind) continue;
    const merged = keepMeta(el, cur);
    // The crop belongs to the picture it was made for.
    if (turns && merged.kind === 'text' && cur.kind === 'text' && merged.style?.color && flipNeutral(merged.style.color) !== merged.style.color)
      merged.style = { ...merged.style, color: cur.style?.color };
    if (merged.kind === 'image' && cur.kind === 'image' && cur.crop && merged.src === cur.src) merged.crop = cur.crop;
    next = setAt(next, path, merged) as Content;
    changed.push(path);
  }
  for (const [path, box] of Object.entries(res.move ?? {})) {
    const cur = getAt(next, path);
    if (!isElement(cur) || !path.startsWith(`${FREE_KEY}.`)) continue;
    next = setAt(next, path, { ...cur, box: { ...cur.box, ...box } }) as Content;
    changed.push(path);
  }
  // What new interactive elements replace: switched off (a ghost in the editor, can be switched on again).
  for (const path of res.hidden ?? []) {
    const cur = getAt(next, path);
    if (!isElement(cur) || cur.hidden) continue;
    next = setAt(next, path, { ...cur, hidden: true }) as Content;
    changed.push(path);
  }
  // Longer words on a page drawn to exact places still have to fit theirs.
  return { content: fitPage({ ...slide, content }, { ...slide, content: next }, { before: deck.client.name, after: deck.client.name }, deck.theme.fonts).content, changed: [...new Set(changed)] };
}

/** New free elements on top of the rest. */
export function addFree(content: Content, els: DeckElement[]): { content: Content; paths: string[] } {
  if (!els.length) return { content, paths: [] };
  const list = (getAt(content, FREE_KEY) as DeckElement[] | undefined) ?? [];
  const z = topZ(content);
  const fresh = els.map((el, i) => ({ ...el, box: { ...el.box, z: z + 1 + i } }));
  return { content: setAt(content, FREE_KEY, [...list, ...fresh]) as Content, paths: fresh.map((_, i) => `${FREE_KEY}.${list.length + i}`) };
}

export const pxSize = (box: { w?: number; h?: number } | undefined) => ({
  w: Math.round(((box?.w ?? 60) / 100) * 1280),
  h: Math.round(((box?.h ?? 60) / 100) * 720),
});

/** The slide settings of an answer as a change to the slide. */
export function answerPatch(slide: Slide, res: SlideAnswer): Partial<Slide> | null {
  if (!res.slide) return null;
  const { scenePreset, ...patch } = res.slide;
  return { ...patch, ...(scenePreset ? { scene: { ...slide.scene, preset: scenePreset, custom: undefined } } : {}) };
}

export interface SlideEdit {
  /** Applied to the slide as it is when the answer is in (edits made meanwhile stay). */
  apply: (slide: Slide) => Slide;
  patch: Partial<Slide> | null;
  note?: string;
  empty: boolean;
}

/**
 * One instruction on a slide that isn't necessarily open: asks, builds the interactive parts, and hands back the change.
 * Where things are is known for free elements only (their boxes); the template's own layout places the rest.
 */
export async function askSlideAway(deck: Deck, slide: Slide, instruction: string, isAdmin: boolean): Promise<SlideEdit> {
  const content = withDecor(slide.content, slide.block);
  const elements = askable(content, isAdmin);
  if (!Object.keys(elements).length) return { apply: (s) => s, patch: null, empty: true };
  const layout: Places = {};
  for (const [path, el] of Object.entries(elements)) {
    const b = el.box;
    if (path.startsWith(`${FREE_KEY}.`) && b?.x !== undefined && b.y !== undefined) layout[path] = { x: b.x, y: b.y, w: b.w ?? 30, h: b.h ?? 6 };
  }
  const look: WidgetLook = widgetLook(deck, slide);
  const res = await api.editSlide({ elements, instruction, context: aiContext(deck, slide, content), layout, look, slide: slideSettings(slide) });
  const [built, rebuilt] = await Promise.all([
    Promise.all(
      (res.build ?? []).map(async (b) => {
        const w = await api.aiWidget({ prompt: b.prompt, look, size: pxSize(b.box) });
        return { kind: 'widget', name: w.name, html: w.html, box: b.box } as DeckElement;
      }),
    ),
    Promise.all(
      (res.rebuild ?? []).map(async (r) => {
        const cur = elements[r.path];
        if (cur?.kind !== 'widget' || !cur.html) return null;
        const w = await api.aiWidget({ prompt: r.prompt, html: cur.html, look, size: pxSize(cur.box) });
        return { path: r.path, html: w.html, name: w.name || cur.name };
      }),
    ),
  ]);
  return {
    apply: (s) => {
      let next = applyAnswer(deck, s, withDecor(s.content, s.block), res).content;
      for (const r of rebuilt) {
        const cur = r && getAt(next, r.path);
        if (r && isElement(cur) && cur.kind === 'widget') next = setAt(next, r.path, { ...cur, html: r.html, name: r.name }) as Content;
      }
      return { ...s, content: stripDecor(addFree(next, built).content, s.block) };
    },
    patch: answerPatch(slide, res),
    note: res.note,
    empty: !Object.keys(res.elements ?? {}).length && !res.slide && !res.move && !res.hidden?.length && !built.length && !rebuilt.some(Boolean),
  };
}
