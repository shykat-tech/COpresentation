/**
 * Ask AI on the whole deck (or the slides picked in the filmstrip): Claude answers one instruction with a `DeckPlan`, a
 * short list of changes from a closed set. What the plan can say directly (page colors, text styles, find and replace,
 * order, show / hide, fonts, brand color) is applied at once by `applyDeckPlan`; new words and layouts are left as one
 * instruction per slide, which the editor sends slide by slide.
 */
import type { AccentMode, Deck, ScenePreset, Slide, SlideStyle, SurfaceMode, TextElement, TextStyle, TransitionKind } from './deck';
import { DEFAULT_TRANSITION } from './deck';
import { walkElements } from './edit';
import { replaceInDeck } from './find';
import { FONTS } from './fonts';
import { fitPage } from './page-fit';
import { replaceInData } from './pages';
import { slideType } from './templates';
import { setAt } from './utils';

const SURFACES = ['deck', 'dark', 'light', 'brand'] as const;
const STYLES = ['auto', 'regular', 'premium', 'immersive'] as const;
const ACCENTS = ['neutral', 'brand'] as const;
const SCENES = ['aurora', 'silk', 'mesh', 'drift', 'halo'] as const;
const TRANSITIONS = ['cut', 'fade', 'push', 'zoom'] as const;
const ROLES = ['eyebrow', 'title', 'subtitle', 'body', 'label', 'quote', 'stat'] as const;
const HEX = /^#[0-9a-f]{6}$/i;

export interface DeckPlan {
  /** Slides whose words, pictures or layout change: one instruction each, carried out by a slide edit. */
  slides: { id: string; instruction: string }[];
  /** Slide settings, the same for several slides. */
  looks: { ids: string[]; patch: Partial<Slide>; scene?: ScenePreset }[];
  /** Text style by role on several slides. */
  texts: { ids: string[]; roles: string[]; style: TextStyle }[];
  replace: { find: string; replace: string }[];
  show: string[];
  hide: string[];
  /** Every slide id in the new order. */
  order?: string[];
  /** New slides: a copy of `like`'s design with words of its own. */
  add: { after: string; like: string; label: string; instruction: string }[];
  theme: { brand?: string; display?: string; body?: string; transition?: TransitionKind };
  /** The client's new name (every `{client}` text follows). */
  client?: string;
  /** Give the whole deck a new look (the template designer does it). */
  restyle?: string;
  note?: string;
}

/** One slide as the plan call sees it. */
export interface DeckOutlineSlide {
  id: string;
  n: number;
  label: string;
  type: string;
  block: string;
  hidden?: boolean;
  page: string;
  style: string;
  accent: string;
  text: string;
  tables?: number;
  interactive?: number;
}

const LIMIT_TEXT = 700;

/** The deck in short, for planning a change across it. */
export function deckOutline(deck: Deck, ids?: string[]): DeckOutlineSlide[] {
  const only = ids?.length ? new Set(ids) : null;
  return deck.slides.flatMap((s, i) => {
    if (only && !only.has(s.id)) return [];
    const texts: string[] = [];
    let tables = 0;
    let interactive = 0;
    walkElements(s.content, (el) => {
      if (el.hidden) return;
      if (el.kind === 'text' && el.value.trim()) texts.push(el.role === 'title' ? `# ${el.value}` : el.value);
      else if (el.kind === 'button') texts.push(`[${el.label}]`);
      else if (el.kind === 'table') tables++;
      else if (el.kind === 'widget') interactive++;
    });
    const text = texts.join(' | ').replace(/\s+/g, ' ');
    return [
      {
        id: s.id,
        n: i + 1,
        label: s.label,
        type: slideType(s),
        block: s.fixed ? 'page' : s.block,
        ...(s.hidden ? { hidden: true } : {}),
        page: s.surface === 'custom' ? (s.surfaceColor ?? 'custom') : s.surface,
        style: s.style,
        accent: s.accent,
        text: text.length > LIMIT_TEXT ? `${text.slice(0, LIMIT_TEXT)}…` : text,
        ...(tables ? { tables } : {}),
        ...(interactive ? { interactive } : {}),
      },
    ];
  });
}

const str = { type: 'string' };
const ids = { type: 'array', items: str };
const obj = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const list = (properties: Record<string, unknown>) => ({ type: 'array', items: obj(properties) });
/** "keep" = unchanged (no nullable types: structured outputs allow only a few). */
const keep = (values: readonly string[]) => ({ type: 'string', enum: ['keep', ...values] });

export const DECK_PLAN_SCHEMA: Record<string, unknown> = obj({
  slides: list({ id: str, instruction: str }),
  looks: list({
    ids,
    surface: keep(SURFACES),
    color: { type: 'string', description: 'Own page color #rrggbb, or ""' },
    style: keep(STYLES),
    accent: keep(ACCENTS),
    scene: keep(SCENES),
    transition: keep(TRANSITIONS),
  }),
  texts: list({
    ids,
    roles: { type: 'array', items: { type: 'string', enum: [...ROLES] } },
    scale: { type: 'number', description: 'Size against now: 1.15 = 15% larger; 0 = unchanged' },
    weight: { type: 'integer', description: '200–800; 0 = unchanged' },
    color: { type: 'string', description: '#rrggbb, or "" = unchanged' },
    font: keep(['display', 'body', ...FONTS.map((f) => f.id)]),
    upper: keep(['yes', 'no']),
    italic: keep(['yes', 'no']),
    align: keep(['left', 'center', 'right']),
  }),
  replace: list({ find: str, replace: str }),
  show: ids,
  hide: ids,
  order: { ...ids, description: 'Every slide id in the new order, or [] = unchanged' },
  add: list({ after: str, like: str, label: str, instruction: str }),
  theme: obj({
    brand: { type: 'string', description: 'Brand color #rrggbb, or ""' },
    headingFont: keep(FONTS.map((f) => f.id)),
    textFont: keep(FONTS.map((f) => f.id)),
    transition: keep(TRANSITIONS),
  }),
  client: { type: 'string', description: 'New client name, or ""' },
  restyle: { type: 'string', description: 'A new look for the whole deck, described; "" = none' },
  note: { type: 'string', description: 'What could not be done and how to do it by hand; "" = everything was' },
});

export const DECK_PLAN_RULES = `You change pitch decks for COdesign, a digital agency, from one instruction by a project manager. You get the deck's slides in
short and answer with a plan (JSON, the schema is enforced). Use the smallest plan that does exactly what was asked:
- replace: the same words changed everywhere (a name, a term, a spelling). It changes every match in the slides you were given.
- looks: slide settings for several slides at once: surface (page: dark, light, brand color, deck = the deck's own) or an own page
  color, style (regular = flat, premium = glass and glow, immersive = a moving background scene), accent (neutral / brand),
  scene, transition into the slide. "keep" leaves a setting as it is. Text colors follow the page by themselves.
- texts: the style of all texts of some roles on several slides (title, subtitle, body, eyebrow, label, quote, stat).
  Only for style; "display" and "body" are the deck's own heading and text fonts.
- theme: for the whole deck: brand color, heading font, text font, transition.
- client: the client's name in the deck's details, when it changes (texts that show it by itself follow); add replaces for the name
  written out in other texts.
- show / hide: switch slides on or off. Hide rather than delete: there is no delete.
- order: all slide ids in their new order, only when the order should change.
- add: a new slide after the slide "after" ("" = first), as a copy of the design of slide "like" (pick the existing slide whose
  layout fits the new content best), with a short label and a full instruction for its words.
- slides: everything else, slide by slide: new words, tone, shorter text, translations, new interactive elements, moving things.
  One self-contained instruction per slide (whoever carries it out sees only that slide and your instruction, so say everything
  it needs, including facts from other slides). List only slides that really need it. For "make the whole deck shorter / in
  another tone / in another language", list every shown slide with text.
- restyle: only when the person asks for a different look overall ("make it minimal and editorial"); leave the rest empty then,
  unless they also asked for something else. Slides of block "page" keep their design in a restyle; change them with looks,
  texts and theme.
Never invent prices, dates, client facts or results. Never use "note" to describe what you did: only for what you could not do,
in one short friendly sentence with the place in the editor where it can be done. Fields that don't apply: [], "", 0 or "keep".`;

/** Check a plan against the deck: only known slides and allowed values stay. `scope` = the only slides it may touch. */
export function cleanDeckPlan(raw: unknown, slideIds: string[], scope?: string[]): DeckPlan {
  const r = (raw ?? {}) as Record<string, unknown>;
  const known = new Set(scope?.length ? scope.filter((id) => slideIds.includes(id)) : slideIds);
  const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []) as Record<string, unknown>[];
  const idList = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && known.has(x)))];
  const one = <T extends string>(v: unknown, values: readonly T[]) => (values.includes(v as T) ? (v as T) : undefined);
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const hex = (v: unknown) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : undefined);
  const font = (v: unknown) => (FONTS.some((f) => f.id === v) ? (v as string) : undefined);
  const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(hi, Math.max(lo, v)) : undefined);
  const drop = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

  const theme = (r.theme ?? {}) as Record<string, unknown>;
  const order = Array.isArray(r.order) ? [...new Set(r.order.filter((x): x is string => typeof x === 'string' && slideIds.includes(x)))] : [];
  const seen = new Set<string>();
  return {
    slides: arr(r.slides).flatMap((s) => {
      const id = s.id as string;
      const instruction = text(s.instruction, 1500);
      if (!known.has(id) || !instruction || seen.has(id)) return [];
      seen.add(id);
      return [{ id, instruction }];
    }),
    looks: arr(r.looks).flatMap((l) => {
      const color = hex(l.color);
      const patch = drop<Partial<Slide>>({
        surface: color ? ('custom' as SurfaceMode) : one(l.surface, SURFACES),
        surfaceColor: color,
        style: one(l.style, STYLES) as SlideStyle | undefined,
        accent: one(l.accent, ACCENTS) as AccentMode | undefined,
        transition: one(l.transition, TRANSITIONS),
      });
      const scene = one(l.scene, SCENES) as ScenePreset | undefined;
      const to = idList(l.ids);
      return to.length && (Object.keys(patch).length || scene) ? [{ ids: to, patch, ...(scene ? { scene } : {}) }] : [];
    }),
    texts: arr(r.texts).flatMap((t) => {
      const yes = (v: unknown) => (v === 'yes' ? true : v === 'no' ? false : undefined);
      const style = drop<TextStyle>({
        scale: num(t.scale, 0.5, 2),
        weight: num(t.weight, 200, 800),
        color: hex(t.color),
        font: t.font === 'display' || t.font === 'body' ? t.font : font(t.font),
        upper: yes(t.upper),
        italic: yes(t.italic),
        align: one(t.align, ['left', 'center', 'right'] as const),
      });
      const to = idList(t.ids);
      const roles = (Array.isArray(t.roles) ? t.roles : []).filter((x): x is string => (ROLES as readonly string[]).includes(x as string));
      return to.length && roles.length && Object.keys(style).length ? [{ ids: to, roles, style }] : [];
    }),
    replace: arr(r.replace).flatMap((x) => (text(x.find, 200) && x.find !== x.replace ? [{ find: text(x.find, 200), replace: text(x.replace, 400) }] : [])),
    show: idList(r.show),
    hide: idList(r.hide),
    ...(order.length > 1 ? { order } : {}),
    add: arr(r.add)
      .slice(0, 8)
      .flatMap((a) => {
        const instruction = text(a.instruction, 1500);
        // The new slide copies a slide of the deck, inside or outside the picked ones.
        return instruction && slideIds.includes(a.like as string)
          ? [{ after: slideIds.includes(a.after as string) ? (a.after as string) : '', like: a.like as string, label: text(a.label, 60) || 'New slide', instruction }]
          : [];
      }),
    // Only for a whole deck: a few picked slides never change the deck's own settings.
    theme: scope?.length
      ? {}
      : drop({ brand: hex(theme.brand), display: font(theme.headingFont), body: font(theme.textFont), transition: one(theme.transition, TRANSITIONS) }),
    ...(!scope?.length && text(r.client, 120) ? { client: text(r.client, 120) } : {}),
    ...(!scope?.length && text(r.restyle, 1500) ? { restyle: text(r.restyle, 1500) } : {}),
    ...(text(r.note, 400) ? { note: text(r.note, 400) } : {}),
  };
}

/** Whether the plan does anything at all. */
export const planIsEmpty = (p: DeckPlan) =>
  !p.slides.length && !p.looks.length && !p.texts.length && !p.replace.length && !p.show.length && !p.hide.length && !p.order && !p.add.length && !p.restyle && !p.client && !Object.keys(p.theme).length;

/** All texts of these roles on a slide in a style (scale multiplies what they have). Locked texts stay. */
export function styleTexts(slide: Slide, roles: string[] | null, style: TextStyle): Slide {
  let content = slide.content;
  walkElements(slide.content, (el, path) => {
    if (el.kind !== 'text' || el.lock || (roles && !roles.includes(el.role))) return;
    const { scale, ...rest } = style;
    const now = (el as TextElement).style;
    const next: TextStyle = { ...now, ...rest };
    if (scale) next.scale = Math.round(Math.min(4, Math.max(0.3, (now?.scale ?? 1) * scale)) * 100) / 100;
    if (rest.color) next.gradient = false;
    content = setAt(content, path, { ...el, style: next }) as Slide['content'];
  });
  return content === slide.content ? slide : { ...slide, content };
}

const inNotes = (s: Slide, find: string, replace: string): Slide => (find && s.notes?.includes(find) ? { ...s, notes: s.notes.split(find).join(replace) } : s);

/**
 * The deck with everything the plan says directly. Slide instructions are left to the caller, as are the new slides'
 * words: `added` lists them with their instruction. `patch` changes a slide's settings (the editor's own, which also turns
 * a fixed page's text colors); `newId` makes an id.
 */
export function applyDeckPlan(
  deck: Deck,
  plan: DeckPlan,
  tools: { patch: (deck: Deck, slide: Slide, patch: Partial<Slide>) => Slide; newId: (slide: Slide) => string; scope?: string[] },
): { deck: Deck; added: { id: string; instruction: string }[] } {
  const scope = tools.scope?.length ? new Set(tools.scope) : null;
  let next = deck;
  if (plan.client && plan.client !== next.client.name) next = { ...next, client: { ...next.client, name: plan.client } };
  const { brand, display, body, transition } = plan.theme;
  if (brand || display || body || transition)
    next = {
      ...next,
      theme: {
        ...next.theme,
        ...(brand ? { brand: { ...next.theme.brand, primary: brand } } : {}),
        ...(display || body ? { fonts: { ...next.theme.fonts, ...(display ? { display } : {}), ...(body ? { body } : {}) } } : {}),
        ...(transition ? { transition: { ...(next.theme.transition ?? DEFAULT_TRANSITION), kind: transition } } : {}),
      },
    };
  for (const { find, replace } of plan.replace) {
    const only = scope ? { ...next, slides: next.slides.filter((s) => scope.has(s.id)) } : next;
    const done = new Map(replaceInDeck(only, find, replace, { matchCase: true }).deck.slides.map((s) => [s.id, s]));
    next = { ...next, slides: next.slides.map((s) => (done.has(s.id) ? inNotes(replaceInData(done.get(s.id)!, find, replace), find, replace) : s)) };
  }
  // Longer names and words on pages drawn to exact places still have to fit theirs.
  if (next !== deck) {
    const names = { before: deck.client.name, after: next.client.name };
    next = { ...next, slides: next.slides.map((s, i) => fitPage(deck.slides[i], s, names, next.theme.fonts)) };
  }
  const each = (to: string[], fn: (s: Slide) => Slide) => (next = { ...next, slides: next.slides.map((s) => (to.includes(s.id) ? fn(s) : s)) });
  for (const l of plan.looks)
    each(l.ids, (s) => tools.patch(next, s, { ...l.patch, ...(l.scene ? { scene: { ...s.scene, preset: l.scene, custom: undefined } } : {}) }));
  for (const t of plan.texts) each(t.ids, (s) => styleTexts(s, t.roles, t.style));
  each(plan.show, (s) => ({ ...s, hidden: false }));
  each(plan.hide, (s) => ({ ...s, hidden: true }));
  // A plan can't leave the deck with nothing to show.
  if (next.slides.every((s) => s.hidden)) next = { ...next, slides: next.slides.map((s, i) => ({ ...s, hidden: deck.slides.find((o) => o.id === s.id)?.hidden ?? i > 0 })) };
  if (plan.order) {
    const rank = new Map(plan.order.map((id, i) => [id, i]));
    // Slides the plan didn't name keep their places; the named ones fill the others in the new order.
    const named = next.slides.filter((s) => rank.has(s.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
    next = { ...next, slides: next.slides.map((s) => (rank.has(s.id) ? named.shift()! : s)) };
  }
  const added: { id: string; instruction: string }[] = [];
  const tail = new Map<string, string>();
  for (const a of plan.add) {
    const like = next.slides.find((s) => s.id === a.like);
    if (!like) continue;
    const { section: _s, workId: _w, notes: _n, ...copy } = structuredClone(like);
    const slide: Slide = { ...copy, id: tools.newId(like), label: a.label, hidden: false };
    // Several new slides after the same one follow each other in the plan's order.
    const after = tail.get(a.after) ?? a.after;
    const at = after ? next.slides.findIndex((s) => s.id === after) + 1 : 0;
    next = { ...next, slides: [...next.slides.slice(0, at), slide, ...next.slides.slice(at)] };
    tail.set(a.after, slide.id);
    added.push({ id: slide.id, instruction: a.instruction });
  }
  return { deck: next, added };
}
