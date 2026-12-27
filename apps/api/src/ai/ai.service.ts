import {
  MAX_SCENE_SCREENS,
  TEMPLATE_DESIGN_RULES,
  TEMPLATE_DESIGN_SCHEMA,
  WIDGET_HTML_MAX,
  WIDGET_RULES,
  cleanTemplateDesign,
  widgetBrief,
  DECK_PLAN_RULES,
  DECK_PLAN_SCHEMA,
  cleanDeckPlan,
  type DeckOutlineSlide,
  type DeckPlan,
  cleanPreset,
  fitWidgetData,
  readWidgetData,
  writeWidgetData,
  type WidgetDataObject,
  type ScenePreset,
  type Slide,
  type MockupDevice,
  type WidgetLook,
  type TemplateDesign,
} from '@pm-deck/shared';
import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import {
  CUSTOM_SCENE_MAX,
  DEVICE_SCENES,
  DeckElement,
  FONTS,
  ICON_NAMES,
  IconName,
  LINEART_NAMES,
  LINEART_RULES,
  TextStyle,
  artSvg,
  parseArtSvg,
  isElement,
  sceneOf,
} from '@pm-deck/shared';

/** What the AI may set in a text's style (anything else it sends is dropped). */
const STYLE_RULES = `"style" (optional; send the whole style object, keep fields you don't change): scale (size multiplier, 0.5–3,
  1 = template size), weight (100–900), italic (bool), upper (bool, capitals), align (left|center|right),
  color (hex like "#f5c66b"; the brand color is given in context.brand), gradient (bool: false = plain solid text),
  font ("display" = deck heading font, "body" = deck text font, or one of: ${FONTS.map((f) => f.id).join(', ')}),
  tracking (letter spacing in em, -0.05–0.3), leading (line height, 0.8–2.2). Omit "style" to keep the look.`;

const num = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined;

/** A text style from Claude, reduced to safe values. */
function cleanStyle(raw: unknown, original: TextStyle | undefined): TextStyle | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return original;
  const r = raw as Record<string, unknown>;
  const out: TextStyle = { ...original };
  const set = <K extends keyof TextStyle>(k: K, v: TextStyle[K] | undefined) => {
    if (!(k in r)) return;
    if (v === undefined) delete out[k];
    else out[k] = v;
  };
  set('scale', num(r.scale, 0.5, 3));
  const w = num(r.weight, 100, 900);
  set('weight', w === undefined ? undefined : Math.round(w / 100) * 100);
  set('italic', typeof r.italic === 'boolean' ? r.italic : undefined);
  set('upper', typeof r.upper === 'boolean' ? r.upper : undefined);
  set('align', r.align === 'left' || r.align === 'center' || r.align === 'right' ? r.align : undefined);
  set('color', typeof r.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(r.color) ? r.color : undefined);
  set('gradient', typeof r.gradient === 'boolean' ? r.gradient : undefined);
  set(
    'font',
    typeof r.font === 'string' && (r.font === 'display' || r.font === 'body' || FONTS.some((f) => f.id === r.font))
      ? r.font
      : undefined,
  );
  set('tracking', num(r.tracking, -0.05, 0.3));
  set('leading', num(r.leading, 0.8, 2.2));
  if (out.scale === 1) delete out.scale;
  return Object.keys(out).length ? out : undefined;
}

export interface EditElementRequest {
  element: DeckElement;
  instruction: string;
  context?: {
    client?: string;
    industry?: string;
    block?: string;
    slideText?: string;
    research?: string;
    brief?: string;
    /** The deck's brand color (hex). */
    brand?: string;
  };
}

export interface EditSlideRequest {
  /** The slide's editable elements by path (e.g. "title", "cards.1.desc"). */
  elements: Record<string, DeckElement>;
  instruction: string;
  context?: EditElementRequest['context'];
  /** Where each element sits, in % of the slide (1280 × 720): for placing new interactive elements. */
  layout?: Record<string, { x?: number; y?: number; w?: number; h?: number }>;
  /** The slide's colors and fonts, for interactive elements built for it. */
  look?: Partial<WidgetLook>;
  /** The slide's own settings now (page, accent, style, scene, transition, type), which the answer may change. */
  slide?: Record<string, unknown>;
}

/**
 * Ask AI on a slide: element edits by path, plus interactive elements to build (each brief goes to `POST /ai/widget`
 * from the editor, one request each, so a long build never holds this answer), widgets to change, elements to switch
 * off once the new ones are in.
 */
export interface EditSlideResult {
  elements: Record<string, DeckElement>;
  build?: { prompt: string; box: { x: number; y: number; w: number; h: number } }[];
  rebuild?: { path: string; prompt: string }[];
  hidden?: string[];
  /** The slide's settings that change (page, accent, style, scene, transition). */
  slide?: SlidePatch;
  /** Free elements (`_free.N`) moved or resized: their new box, % of the slide. */
  move?: Record<string, { x: number; y: number; w?: number; h?: number }>;
  note?: string;
}

export interface EditDeckRequest {
  /** The deck's slides in short (`deckOutline`). */
  slides: DeckOutlineSlide[];
  /** Only these slides may change (picked in the filmstrip); unset = the whole deck. */
  scope?: string[];
  instruction: string;
  /** Client, brief, look now… */
  context?: Record<string, unknown>;
}

export type SlidePatch = Pick<Partial<Slide>, 'surface' | 'surfaceColor' | 'accent' | 'style' | 'transition'> & { scenePreset?: ScenePreset };

/** The slide settings Claude may change, reduced to known values. */
export function cleanSlidePatch(raw: unknown): SlidePatch | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const pick = <T extends string>(v: unknown, list: readonly T[]) => (list.includes(v as T) ? (v as T) : undefined);
  const color = typeof r.surfaceColor === 'string' && /^#[0-9a-f]{6}$/i.test(r.surfaceColor) ? r.surfaceColor : undefined;
  const surface = color ? 'custom' : pick(r.surface, ['deck', 'dark', 'light', 'brand'] as const);
  const out: SlidePatch = {
    ...(surface ? { surface } : {}),
    ...(color ? { surfaceColor: color } : {}),
  };
  const accent = pick(r.accent, ['neutral', 'brand'] as const);
  const style = pick(r.style, ['auto', 'regular', 'premium', 'immersive'] as const);
  const transition = pick(r.transition, ['cut', 'fade', 'push', 'zoom'] as const);
  const scenePreset = pick(r.scene, ['aurora', 'silk', 'mesh', 'drift', 'halo'] as const);
  if (accent) out.accent = accent;
  if (style) out.style = style;
  if (transition) out.transition = transition;
  if (scenePreset) out.scenePreset = scenePreset;
  return Object.keys(out).length ? out : undefined;
}

const SLIDE_SETTINGS = `surface ("dark" | "light" | "brand" | "deck" = the deck's page), surfaceColor (a hex page color instead), accent ("neutral" |
  "brand"), style ("regular" | "premium" = glass and glow | "immersive" = a moving background), scene (the moving background:
  "aurora" | "silk" | "mesh" | "drift" | "halo"; needs style "immersive"), transition ("cut" | "fade" | "push" | "zoom")`;

const SLIDE_SYSTEM = `You edit one slide of a COdesign client pitch deck as a whole.
COdesign is a Dhaka-based design and technology studio. Decks are calm, confident and easy to read.
You receive the slide's elements as JSON keyed by path, some context, and the user's instruction.
Change only what the instruction needs; leave everything else out of your answer.
Return ONLY JSON: {"edits": [{"path": "<a path from the input>", "element": <the full updated element, same "kind">}],
"add": [{"build": "<what to build>", "box": {"x": 0, "y": 0, "w": 0, "h": 0}}],
"hide": ["<a path from the input>"], "rebuild": [{"path": "<a widget path>", "change": "<what to change>"}],
"move": {"<a _free path>": {"x": 0, "y": 0}}, "slide": {}, "note": "<optional>"}.
Every key is optional. No prose, no code fences. Never invent paths.
- "edits": change elements' words and looks.
- "add" (at most 2): an INTERACTIVE element (a canvas) built for this slide: anything the audience can play with or that
  moves: a configurable building, a map, a product configurator, a simulation, a calculator, an animated diagram, a
  timeline, a before/after, a chart that reacts… Use it whenever the instruction asks for something interactive,
  animated, a canvas, a drawing the user can change, or a visual no existing element can show. "build" = a complete,
  specific brief for the developer who builds it (what it shows, every control and what it does, how it looks, the
  client's context); it is built separately as a self-contained HTML document in the slide's colors and fonts.
  "box" = where it goes, in % of the slide (x, y = top-left; w, h = size; a 16:9 slide, so h 100 = w 56). Use
  "layout" (each element's box in %) to place it: over the elements it replaces (list those in "hide"), or in free
  space; never over the title or text that stays. Keep 4% from the slide edges.
  When a title or text stays on the slide, say in "build" not to repeat it; when the new element brings its own title,
  put the slide's title and subtitle in "hide". Never show the same title twice.
- "hide": switch off elements the new one replaces, or that the user asks to remove (they can be switched on again).
  When it replaces a whole group (a logo wall, a list), hide every element of that group, names and logos alike. A
  logo wall's grid lines, boxes and "+ Add" buttons aren't elements: they go once all its clients are hidden, so when
  asked to remove an empty grid behind something, hide every client still in it. If none is left, say in "note" that
  the "+" buttons and editing pills only show in the editor.
- "rebuild": change how an existing interactive element (kind "widget" in the input) works or looks. When only its words,
  numbers, prices, colors or list items change and it comes with "data", put it in "edits" instead: {"path", "element":
  {"kind": "widget", "data": <the whole data object, same keys, with your changes; lists may grow or shrink>}}.
- "move": {"<path>": {"x", "y", "w", "h"}} moves or resizes free elements only (paths that start with "_free."), in % of the
  slide, w and h optional. Use "layout" for where things are now; elements with the same "group" belong to one card: move
  them together by the same distance. Keep everything on the slide and nothing overlapping.
- "slide": the slide's own settings, only what changes: ${SLIDE_SETTINGS}.
  On a page whose elements are all "_free." the text colors follow a switch between light and dark by themselves.
You cannot move or resize elements of the slide's layout (paths that don't start with "_free."). When the instruction (or
part of it) needs that or something else you can't do, do what you can and say in "note", in one short friendly sentence,
what you could not do and how the user can do it in the editor (e.g. "Drag the title to move it"). Never use "note" to
describe edits you made: leave it out whenever you could do everything asked.
Rules per kind:
- text: keep "role". "value" = the words: keep roughly the original length unless asked otherwise. No markdown.
  Keep {tokens} such as {client} or {n} unless the user asks to replace them.
  ${STYLE_RULES}
- button: change "label" and/or "href".
- icon: "name" must be one of: ${ICON_NAMES.join(', ')}.
- lineart: "name" must be one of: ${LINEART_NAMES.join(', ')}.
- image: you may change "alt" and "frame" (none, or a photo scene: ${DEVICE_SCENES.map((d) => `scene:${d.id} = ${d.label}`).join(', ')}). Keep "src".
- shape: you may change "fill" and "stroke" (a hex color, "accent", "fg" or "").
- table: "rows" (an array of rows of cell texts; the first row is the header; keep the number of columns).
Keep the slide coherent: titles, body text and labels should read as one voice.`;

const SYSTEM = `You edit one element of a COdesign client pitch deck.
COdesign is a Dhaka-based design and technology studio. Decks are calm, confident and easy to read.
You receive the element as JSON, some slide context, and the user's instruction.
Return ONLY the updated element as a single JSON object with the same "kind". No prose, no code fences.
Rules:
- text: keep "role". "value" = the words: keep roughly the original length unless asked otherwise. No markdown.
  ${STYLE_RULES}
- button: change "label" and/or "href".
- icon: "name" must be one of: ${ICON_NAMES.join(', ')}.
- lineart: "name" must be one of: ${LINEART_NAMES.join(', ')}.
- image: you may change "alt", "frame" (none, or a photo scene: ${DEVICE_SCENES.map((d) => `scene:${d.id} = ${d.label}`).join(', ')}) and "href". Keep "src" unless the user gives a new image URL.`;

export interface LineArtRequest {
  /** What the drawing should show, e.g. "a secure sign-in". */
  prompt: string;
  /** The current drawing as SVG: set = change it rather than start over. */
  svg?: string;
}

export interface WidgetRequest {
  prompt?: string;
  /** The current code, to change rather than start over. */
  html?: string;
  look?: Partial<WidgetLook>;
  size?: { w?: number; h?: number };
}

export interface TemplateDesignRequest {
  prompt?: string;
  current?: string;
}

export interface SceneRequest {
  /** What the PM wants, e.g. "slow liquid gold waves". */
  prompt: string;
  /** The scene's current code: set = change it rather than start over. */
  html?: string;
  /** The slide's current scene colors, for a fitting first look in the preview. */
  colors?: { colorA?: string; colorB?: string; background?: string };
}

const SCENE_SYSTEM = `You write animated background scenes for slides of a pitch deck: one self-contained HTML document.
It should look like a premium, designed background (think Stripe, Linear or Apple keynote backdrops): the requested
effect must clearly read at default settings, with real depth, light and color variation, not a flat wash.
It sits behind the slide's text, so keep motion slow and smooth, avoid fine high-contrast detail and flashing, and
keep a darker or quieter base so white or dark text stays readable. Prefer a full-screen <canvas> with a WebGL fragment shader; use 2D canvas or
CSS only when that clearly suits the request better.

The page that hosts you runs it in a sandboxed iframe and provides, before your code runs:
  window.scene = { colorA, colorB, background,   // hex strings: the slide's two scene colors and page background
                   intensity, noise, speed, grain, mouse,  // numbers 0..1 from the PM's sliders (defaults ~0.5)
                   pointer: { x, y },             // pointer over the slide, -0.5..0.5, y up
                   reducedMotion,                 // true = draw one still frame, no animation
                   rgb(hex) }                     // -> [r, g, b] in 0..1, for shader uniforms
  window.addEventListener('scene', ...)           // fires when any of those settings change
  CSS variables --scene-a, --scene-b, --scene-bg on <html>
  html, body and canvas are already full size with no margin; canvas is display:block.

Hard rules:
- Read colors and sliders from window.scene EVERY frame (they change live): never hard-code the palette. Map
  speed to animation speed (0 = frozen-ish, 1 = lively), intensity to contrast/brightness, noise to the amount of
  distortion/detail, grain to film grain, mouse to how much the pointer bends the scene (0 = not at all).
- No external files, fonts, images, CDNs, imports or network requests. Everything inline.
- Size the canvas to innerWidth/innerHeight times min(devicePixelRatio, 1.5); handle resize.
- requestAnimationFrame loop; skip work while document.hidden; if scene.reducedMotion draw a single frame.
- If WebGL is unavailable, fall back to a CSS gradient of var(--scene-bg), var(--scene-a), var(--scene-b) on body.
- Keep it under 20 KB. Plain JavaScript, no frameworks. No alert/prompt, no forms, no links.
- Background color should match scene.background closely so the slide's text keeps its contrast.
- Light pages (scene.background is light): adding light or glow onto white shows nothing and pale tints look chalky.
  Build depth there with white sheen highlights, the deep color in folds and shadows, and saturated (not gray) shading.

Answer with the HTML document only, no prose and no code fences. The very first line must be
<!-- name: <2-4 word scene name> -->`;

/**
 * Room for an answer. Claude's thinking counts towards this limit, so a small one ends with no answer at all
 * ("sometimes Ask AI doesn't work"). It is only a ceiling: unused room costs nothing.
 */
const MAX_TOKENS = 32_000;

type Ask = {
  system: string;
  content: string | Anthropic.Beta.BetaContentBlockParam[];
  effort?: 'low' | 'medium' | 'high';
  maxTokens?: number;
  /** A JSON schema the answer must follow (structured output). */
  schema?: Record<string, unknown>;
  /** What to say when even that much room wasn't enough. */
  tooLong?: string;
};

/** Claude answered, but not with something usable: asking once more usually works. */
class BadAnswer extends BadRequestException {}

/** The connection to Claude dropped, or it got overloaded, halfway through an answer (the SDK only retries before one starts). */
const cutOff = (e: unknown) =>
  e instanceof Anthropic.APIConnectionError ||
  (e instanceof Anthropic.APIError && (e.status === undefined || e.status === 529) && !(e instanceof Anthropic.APIUserAbortError));

@Injectable()
export class AiService {
  private client: Anthropic | null = null;

  get model() {
    return process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
  }

  get configured() {
    return Boolean(process.env.ANTHROPIC_API_KEY);
  }

  private get anthropic() {
    if (!this.configured) {
      throw new ServiceUnavailableException('AI features are off: the server isn’t connected to Claude. An admin needs to add the API key (ANTHROPIC_API_KEY).');
    }
    this.client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    return this.client;
  }

  /** One request, streamed so a long answer never hits a timeout. Returns the answer's text. */
  private async ask(opts: Ask): Promise<string> {
    const msg = await this.anthropic.beta.messages
      .stream({
        model: this.model,
        max_tokens: opts.maxTokens ?? MAX_TOKENS,
        // A false-positive decline is answered by another model instead of failing.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: opts.system,
        output_config: {
          effort: opts.effort ?? 'medium',
          ...(opts.schema ? { format: { type: 'json_schema' as const, schema: opts.schema } } : {}),
        },
        messages: [{ role: 'user', content: opts.content }],
      })
      .finalMessage();
    // Newer than the SDK's list of stop reasons.
    const stop = msg.stop_reason as string | null;
    if (stop === 'refusal') throw new BadRequestException('Claude declined this request. Try wording it differently.');
    if (stop === 'max_tokens') throw new BadRequestException(opts.tooLong ?? 'That was too much for one answer. Ask for a smaller change.');
    if (stop === 'schema_enforcement_failed') throw new BadAnswer('Claude’s answer came back broken. Try again.');
    return msg.content
      .map((b) => (b.type === 'text' ? b.text : ''))
      .join('')
      .trim();
  }

  /** `ask` + reading the answer, tried once more when the answer was cut off or unusable. */
  private async answer<T>(opts: Ask, read: (text: string) => T): Promise<T> {
    const once = async () => read(await this.ask(opts));
    try {
      return await once();
    } catch (e) {
      if (!(e instanceof BadAnswer) && !cutOff(e)) throw e;
      console.warn('[claude] asking again:', (e as Error).message);
      return once();
    }
  }

  async editElement(req: EditElementRequest): Promise<DeckElement> {
    if (!isElement(req?.element) || !req.instruction?.trim()) {
      throw new BadRequestException('element and instruction are required');
    }
    const original = req.element;
    // Never ship uploaded image bytes to the model.
    const forModel =
      original.kind === 'image' && original.src.startsWith('data:')
        ? { ...original, src: '[uploaded image]' }
        : original;

    const raw = await this.answer(
      {
        system: SYSTEM,
        content: JSON.stringify({
          element: forModel,
          context: Object.fromEntries(
            Object.entries(req.context ?? {})
              .filter(([, v]) => typeof v === 'string' && v)
              .map(([k, v]) => [k, (v as string).slice(0, 4000)]),
          ),
          instruction: req.instruction.trim(),
        }),
      },
      (text) => this.parse(text),
    );
    return this.validate(original, raw);
  }

  /** Plan a change across the deck from one instruction: what applies directly, and one instruction per slide for the rest. */
  async editDeck(req: EditDeckRequest): Promise<DeckPlan> {
    const instruction = typeof req?.instruction === 'string' ? req.instruction.trim().slice(0, 3000) : '';
    const slides = (Array.isArray(req?.slides) ? req.slides : []).filter((s) => s && typeof s.id === 'string').slice(0, 200);
    if (!instruction || !slides.length) throw new BadRequestException('slides and instruction are required');
    const all = slides.map((s) => s.id);
    const scope = Array.isArray(req.scope) ? req.scope.filter((id) => all.includes(id)) : [];
    const raw = await this.json<unknown>({
      system: DECK_PLAN_RULES,
      schema: DECK_PLAN_SCHEMA,
      effort: 'low',
      content: JSON.stringify({
        slides,
        ...(scope.length ? { onlyTheseSlides: scope } : {}),
        context: Object.fromEntries(
          Object.entries(req.context ?? {})
            .filter(([, v]) => typeof v === 'string' && v)
            .map(([k, v]) => [k, (v as string).slice(0, 4000)]),
        ),
        instruction: scope.length ? `${instruction}\n(Only the slides in onlyTheseSlides may change; the others are there for context.)` : instruction,
      }),
    });
    return cleanDeckPlan(raw, all, scope);
  }

  /**
   * Edit a whole slide from one instruction. Claude answers with element replacements by path; each is
   * checked like a single-element edit (same kind, safe fields only). Returns only the elements that changed.
   */
  async editSlide(req: EditSlideRequest): Promise<EditSlideResult> {
    const input = req?.elements;
    if (!input || typeof input !== 'object' || !req.instruction?.trim()) {
      throw new BadRequestException('elements and instruction are required');
    }
    const entries = Object.entries(input).filter(([, el]) => isElement(el));
    if (!entries.length) throw new BadRequestException('This slide has nothing to edit');
    if (entries.length > 300) throw new BadRequestException('This slide has too much on it to change in one go. Select a few elements and ask about those.');
    // What Claude needs to see: content only (no layout, animation or uploaded image bytes).
    const forModel = Object.fromEntries(
      entries.map(([path, el]) => {
        const { box: _b, anim: _a, lock: _l, show: _s, hidden: _h, link: _k, design: _d, ...rest } = el as DeckElement & Record<string, unknown>;
        const lean = { ...rest } as Record<string, unknown>;
        if (el.kind === 'image') {
          lean.src = el.src.startsWith('data:') ? '[uploaded image]' : el.src;
          delete lean.crop;
          delete lean.fx;
          delete lean.mockup;
          delete lean.mockupLook;
        }
        if (el.kind === 'text') delete lean.rich;
        // An interactive element by name only: its code would crowd out the rest ("rebuild" changes it).
        if (el.kind === 'widget') {
          const data = el.preset?.data ?? readWidgetData(el.html);
          const fits = data && JSON.stringify(data).length < 9000;
          return [path, { kind: 'widget', name: el.name || 'Interactive', ...(el.preset ? { builtIn: true } : {}), ...(fits ? { data } : {}) }];
        }
        return [path, lean];
      }),
    );

    const answer = await this.answer(
      {
        system: SLIDE_SYSTEM,
        content: JSON.stringify({
          elements: forModel,
          layout: cleanLayout(req.layout, input),
          slide: req.slide && typeof req.slide === 'object' ? JSON.parse(JSON.stringify(req.slide).slice(0, 1500).replace(/[^}]*$/, '') || '{}') : undefined,
          context: Object.fromEntries(
            Object.entries(req.context ?? {})
              .filter(([, v]) => typeof v === 'string' && v)
              .map(([k, v]) => [k, (v as string).slice(0, 4000)]),
          ),
          instruction: req.instruction.trim(),
        }),
      },
      (text) => this.parse(text),
    );
    const raw = answer as { edits?: unknown; note?: unknown; add?: unknown; hide?: unknown; rebuild?: unknown; move?: unknown; slide?: unknown };
    const edits = Array.isArray(raw.edits) ? raw.edits : [];
    const out: Record<string, DeckElement> = {};
    for (const e of edits as { path?: unknown; element?: unknown }[]) {
      const path = typeof e?.path === 'string' ? e.path : '';
      const original = input[path];
      if (!original || !isElement(original) || !e.element || typeof e.element !== 'object') continue;
      try {
        // Missing "kind" means the same kind; a different kind is refused by validate().
        const next = this.validate(original, { kind: original.kind, ...(e.element as object) });
        if (JSON.stringify(next) !== JSON.stringify(original)) out[path] = next;
      } catch {
        /* an edit that changes the element type is skipped, the others still apply */
      }
    }
    const note = typeof raw.note === 'string' && raw.note.trim() ? raw.note.trim().slice(0, 300) : undefined;
    const hidden = (Array.isArray(raw.hide) ? raw.hide : []).filter(
      (p): p is string => typeof p === 'string' && isElement(input[p]) && !out[p],
    );

    const build = (Array.isArray(raw.add) ? raw.add : [])
      .map((a: { build?: unknown; box?: Record<string, unknown> }) => ({
        prompt: typeof a?.build === 'string' ? a.build.trim().slice(0, 3000) : '',
        box: slideBox(a?.box),
      }))
      .filter((a) => a.prompt)
      .slice(0, 2);
    const rebuild = (Array.isArray(raw.rebuild) ? raw.rebuild : [])
      .map((r: { path?: unknown; change?: unknown }) => ({
        path: typeof r?.path === 'string' ? r.path : '',
        prompt: typeof r?.change === 'string' ? r.change.trim().slice(0, 3000) : '',
      }))
      .filter((r) => r.prompt && input[r.path]?.kind === 'widget')
      .slice(0, 2);
    const move: NonNullable<EditSlideResult['move']> = {};
    for (const [path, b] of Object.entries((raw.move && typeof raw.move === 'object' ? raw.move : {}) as Record<string, Record<string, unknown>>)) {
      if (!path.startsWith('_free.') || !input[path] || !b || typeof b !== 'object') continue;
      const n = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v * 100) / 100)) : undefined);
      const [x, y, w, h] = [n(b.x, -20, 98), n(b.y, -20, 98), n(b.w, 1, 120), n(b.h, 0.1, 120)];
      if (x !== undefined && y !== undefined) move[path] = { x, y, ...(w ? { w } : {}), ...(h ? { h } : {}) };
    }
    const slide = cleanSlidePatch(raw.slide);
    return {
      elements: out,
      ...(Object.keys(move).length ? { move } : {}),
      ...(slide ? { slide } : {}),
      ...(build.length ? { build } : {}),
      ...(rebuild.length ? { rebuild } : {}),
      ...(hidden.length ? { hidden } : {}),
      note,
    };
  }

  /**
   * Pick the section of a web page that is most useful as a design reference.
   * Text only: Claude sees the list of blocks found on the page, never the screenshot.
   */
  async pickSection(input: {
    url: string;
    siteName: string;
    hint: string;
    sections: { tag: string; heading: string; text: string; y: number; height: number }[];
  }): Promise<{ index: number; label: string }> {
    const raw = (await this.answer(
      {
        system: `You help COdesign PMs build a library of website design references.
You get the blocks found on one web page, top to bottom, with their position in pixels on a 1440px-wide page.
Pick the ONE block that is most valuable to show a client as a reference.
If "hint" is set, pick the block that best matches it. Otherwise prefer the most distinctive designed section,
usually the hero (first large block under the navigation) unless something else clearly stands out.
Never pick cookie banners, navigation bars or footers unless the hint asks for them.
Return ONLY JSON: {"index": <number>, "label": "<2-5 word section name, e.g. Immersive hero, Product listing grid>"}`,
        content: JSON.stringify({
          url: input.url,
          site: input.siteName,
          hint: input.hint || null,
          blocks: input.sections.map((s, index) => ({ index, ...s })),
        }),
      },
      (text) => this.parse(text),
    )) as { index?: unknown; label?: unknown };
    const index = Number(raw.index);
    if (!Number.isInteger(index) || index < 0 || index >= input.sections.length) {
      throw new BadRequestException('Claude picked a block that does not exist');
    }
    const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 60) : '';
    return { index, label };
  }

  /** One request with a JSON-schema response (structured outputs). */
  json<T>(opts: Omit<Ask, 'schema' | 'tooLong'> & { schema: Record<string, unknown> }): Promise<T> {
    return this.answer(opts, (text) => {
      try {
        return JSON.parse(text) as T;
      } catch {
        return this.parse(text) as T;
      }
    });
  }

  /**
   * Free-text research, optionally with web search. Continues paused turns (long
   * server-side search runs) and returns the notes plus every page the searches found.
   */
  async research(opts: {
    system: string;
    content: string;
    maxSearches: number;
    effort?: 'low' | 'medium' | 'high';
  }): Promise<{ notes: string; sources: { title: string; url: string }[] }> {
    const tools: Anthropic.Beta.BetaToolUnion[] =
      opts.maxSearches > 0 ? [{ type: 'web_search_20260318', name: 'web_search', max_uses: opts.maxSearches }] : [];
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: opts.content }];
    const sources = new Map<string, string>();
    let notes = '';
    for (let turn = 0; turn < 6; turn++) {
      const msg = await this.anthropic.beta.messages
        .stream({
          model: this.model,
          max_tokens: 32000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: opts.system,
          output_config: { effort: opts.effort ?? 'medium' },
          tools,
          messages,
        })
        .finalMessage();
      if (msg.stop_reason === 'refusal') throw new BadRequestException('Claude declined to research this. Check the client’s name and website, or reword what to look into.');
      for (const block of msg.content) {
        if (block.type === 'text') notes += block.text;
        // A search error arrives as an object instead of a list of results; skip it.
        if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
          for (const r of block.content) if (!sources.has(r.url)) sources.set(r.url, r.title || r.url);
        }
      }
      if (msg.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: msg.content });
    }
    return { notes: notes.trim(), sources: [...sources].map(([url, title]) => ({ url, title })) };
  }

  /**
   * Find the screen in a device photo whose screen isn't see-through (mockup library). Claude looks at the photo
   * and answers the screen's four corners in pixels of the picture as sent; the browser then snaps them to the
   * screen's edges and erases the screen. Answers fractions of the photo, clockwise from the screen's top-left.
   */
  async findScreen(req: FindScreenRequest): Promise<FindScreenResult> {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(req?.image ?? ''));
    if (!m) throw new BadRequestException('Send the photo as a JPEG, PNG or WebP picture');
    if (m[2].length > 6_000_000) throw new BadRequestException('The photo is too large; send it at most 1568 px wide');
    const w = Math.round(Number(req.width));
    const h = Math.round(Number(req.height));
    if (!(w > 0 && h > 0 && w <= 4000 && h <= 4000)) throw new BadRequestException('Give the picture’s width and height');
    const point = { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x', 'y'], additionalProperties: false };
    type P = { x: number; y: number };
    const ans = await this.json<{
      screens: { device: MockupDevice; topLeft: P; topRight: P; bottomRight: P; bottomLeft: P }[];
      note: string;
    }>({
      system: FIND_SCREEN_SYSTEM,
      effort: 'high',
      schema: {
        type: 'object',
        properties: {
          screens: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                device: { type: 'string', enum: ['phone', 'tablet', 'laptop', 'desktop', 'watch', 'other'] },
                topLeft: point,
                topRight: point,
                bottomRight: point,
                bottomLeft: point,
              },
              required: ['device', 'topLeft', 'topRight', 'bottomRight', 'bottomLeft'],
              additionalProperties: false,
            },
          },
          note: { type: 'string' },
        },
        required: ['screens', 'note'],
        additionalProperties: false,
      },
      content: [
        { type: 'image', source: { type: 'base64', media_type: m[1] as 'image/jpeg' | 'image/png' | 'image/webp', data: m[2] } },
        {
          type: 'text',
          text: `This picture is ${w} × ${h} pixels (x to the right, y down, from its top-left). Find every device screen in it and give each one's four corners in these pixels.`,
        },
      ],
    });
    const ok = (p: P) => Number.isFinite(p?.x) && Number.isFinite(p?.y);
    const area = (q: [number, number][]) => Math.abs(q.reduce((t, p, i) => t + p[0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * p[1], 0)) / 2;
    const screens = (Array.isArray(ans.screens) ? ans.screens : [])
      .map((sc) => {
        const corners = [sc.topLeft, sc.topRight, sc.bottomRight, sc.bottomLeft];
        if (!corners.every(ok)) return null;
        const quad = corners.map((p) => [Math.min(1.2, Math.max(-0.2, p.x / w)), Math.min(1.2, Math.max(-0.2, p.y / h))] as [number, number]);
        return { device: sc.device, quad, area: area(quad) };
      })
      // A screen smaller than 0.2% of the photo (or a crossed shape) is not a usable answer.
      .filter((sc): sc is { device: MockupDevice; quad: [number, number][]; area: number } => !!sc && sc.area >= 0.002)
      .sort((a, b) => b.area - a.area)
      .slice(0, MAX_SCENE_SCREENS)
      .map(({ device, quad }) => ({ device, quad }));
    const note = ans.note?.trim().slice(0, 300) || undefined;
    if (!screens.length) return { found: false, screens: [], note: note || 'No screen found in this photo.' };
    return { found: true, screens, note };
  }

  /**
   * A template's look from a description (AI-built templates, "Restyle with AI"): a `TemplateDesign`, checked and
   * clamped. `current` = a line on the deck's look now, when the design should change it rather than start over.
   */
  async templateDesign(req: TemplateDesignRequest): Promise<TemplateDesign> {
    const prompt = typeof req?.prompt === 'string' ? req.prompt.trim().slice(0, 3000) : '';
    if (!prompt) throw new BadRequestException('Describe the look you want');
    const current = typeof req.current === 'string' ? req.current.trim().slice(0, 1500) : '';
    const raw = await this.json<TemplateDesign>({
      system: TEMPLATE_DESIGN_RULES,
      content: current
        ? `The deck looks like this now: ${current}\n\nChange its look: ${prompt}\nKeep what wasn't asked to change.`
        : `Design a template: ${prompt}`,
      schema: TEMPLATE_DESIGN_SCHEMA,
      effort: 'low',
    });
    return cleanTemplateDesign(raw);
  }

  /** Write (or change) an interactive element: one self-contained HTML document in the slide's look. */
  async widget(req: WidgetRequest): Promise<{ html: string; name: string }> {
    const prompt = typeof req?.prompt === 'string' ? req.prompt.trim().slice(0, 10_000) : '';
    if (!prompt) throw new BadRequestException('Describe the interactive element you want');
    const current = typeof req.html === 'string' && req.html.trim() ? req.html.slice(0, 120_000) : '';
    const color = (v: unknown, d: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
    const font = (v: unknown, d: string) => (typeof v === 'string' && /^[\w\s'",.-]{1,200}$/.test(v) ? v : d);
    const l = req.look ?? {};
    const look: WidgetLook = {
      bg: color(l.bg, '#0a0a0b'),
      fg: color(l.fg, '#f2f2f3'),
      card: color(l.card, '#141417'),
      accent: color(l.accent, '#d4d4d8'),
      brand: color(l.brand, '#3b82f6'),
      tone: l.tone === 'light' ? 'light' : 'dark',
      display: font(l.display, "'Poppins', system-ui, sans-serif"),
      body: font(l.body, "'Inter Tight Variable', system-ui, sans-serif"),
    };
    const w = Number(req.size?.w);
    const h = Number(req.size?.h);
    const size = w > 100 && h > 60 ? { w: Math.min(4000, w), h: Math.min(4000, h) } : undefined;
    // Medium effort (the default): a widget is mostly writing code Claude already knows; deep thinking made a build take minutes.
    let html = await this.answer(
      {
        maxTokens: 64_000,
        system: WIDGET_RULES,
        content: current
          ? `${widgetBrief(look, size)}\n\nHere is the current element:\n\n${current}\n\nChange it: ${prompt}\nKeep everything that wasn't asked to change. Return the whole updated document.`
          : `${widgetBrief(look, size)}\n\nMake this: ${prompt}`,
        tooLong: 'It came out too long; try a simpler idea',
      },
      (text) => text,
    );
    const fence = /```(?:html)?\s*\n([\s\S]*?)```/i.exec(html);
    if (fence) html = fence[1].trim();
    const start = html.search(/<!--\s*name:|<!doctype|<html/i);
    if (start < 0) throw new BadRequestException('Claude didn’t come back with a working element. Try again, or describe it differently.');
    html = html.slice(start);
    if (html.length > WIDGET_HTML_MAX) throw new BadRequestException('It came out too big for a slide. Ask for something simpler.');
    const name = /^<!--\s*name:\s*([^>]*?)\s*-->/i.exec(html)?.[1]?.slice(0, 60) || 'Interactive';
    return { html, name };
  }

  /** Write (or change) a custom background scene: self-contained HTML that uses the scene API. */
  async scene(req: SceneRequest): Promise<{ html: string; name: string }> {
    const prompt = req?.prompt?.trim();
    if (!prompt) throw new BadRequestException('Describe the background you want');
    const current = typeof req.html === 'string' && req.html.trim() ? req.html.slice(0, 60_000) : '';
    const colors = req.colors ?? {};
    let html = await this.answer(
      {
        system: SCENE_SYSTEM,
        content: current
          ? `Here is the current scene:\n\n${current}\n\nChange it: ${prompt.slice(0, 2000)}\nKeep everything that wasn't asked to change. Return the whole updated document.`
          : `Make this background: ${prompt.slice(0, 2000)}\nThe slide currently uses colorA ${colors.colorA ?? '?'}, colorB ${colors.colorB ?? '?'}, background ${colors.background ?? '?'} (read them from window.scene, don't hard-code them).`,
        tooLong: 'The scene came out too long; try a simpler idea',
      },
      (text) => text,
    );
    // Tolerate a code fence around the answer.
    const fence = /```(?:html)?\s*\n([\s\S]*?)```/i.exec(html);
    if (fence) html = fence[1].trim();
    const start = html.search(/<!--\s*name:|<!doctype|<html|<canvas|<style|<script|<div/i);
    if (start < 0) throw new BadRequestException('Claude didn’t come back with a background. Try again, or describe it differently.');
    html = html.slice(start);
    if (html.length > CUSTOM_SCENE_MAX) throw new BadRequestException('The background came out too big. Ask for something simpler.');
    const name = /^<!--\s*name:\s*([^>]*?)\s*-->/i.exec(html)?.[1]?.slice(0, 40) || 'AI scene';
    return { html, name };
  }

  /** Draw (or change) a line-art illustration: Claude writes SVG, kept only as safe path data. */
  async lineArt(req: LineArtRequest): Promise<{ svg: string; name: string }> {
    const prompt = req?.prompt?.trim();
    if (!prompt) throw new BadRequestException('Describe the drawing you want');
    const current = typeof req.svg === 'string' && req.svg.trim() ? req.svg.slice(0, 60_000) : '';
    const art = await this.answer(
      {
        system: LINEART_RULES,
        content: current
          ? `Here is the current drawing:\n\n${current}\n\nChange it: ${prompt.slice(0, 1000)}\nKeep what wasn't asked to change. Return the whole SVG.`
          : `The drawing: ${prompt.slice(0, 1000)}`,
        tooLong: 'The drawing came out too long; try a simpler idea',
      },
      (text) => {
        const drawn = parseArtSvg(text, 'AI drawing');
        if (!drawn) throw new BadAnswer('Claude didn’t come back with a drawing. Try again, or describe it differently.');
        return drawn;
      },
    );
    return { svg: artSvg(art), name: art.name };
  }

  private parse(text: string): unknown {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end < start) throw new BadAnswer('Claude’s answer came back incomplete. Try again.');
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      throw new BadAnswer('Claude’s answer came back broken. Try again.');
    }
  }

  /** Accept only safe changes of the same element kind. */
  private validate(original: DeckElement, raw: unknown): DeckElement {
    // Claude sometimes wraps the answer ({ element: {...} }) or leaves "kind" out: both mean the same element.
    let obj = raw as Record<string, unknown> | null;
    if (obj && typeof obj === 'object' && !('kind' in obj) && obj.element && typeof obj.element === 'object') {
      obj = obj.element as Record<string, unknown>;
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new BadRequestException('Ask AI gave an answer it can’t use. Try again.');
    if (obj.kind === undefined) obj = { ...obj, kind: original.kind };
    if (!isElement(obj) || obj.kind !== original.kind) {
      const what: Record<string, string> = { text: 'a text', image: 'a picture', button: 'a button', icon: 'an icon', lineart: 'a line drawing', shape: 'a shape', table: 'a table', chart: 'a chart', embed: 'a video' };
      throw new BadRequestException(
        `Ask AI changes what’s inside ${what[original.kind] ?? 'this element'}, it can’t turn it into ${what[String(obj.kind)] ?? 'another kind of element'}. Add that from Insert instead, then ask AI to fill it.`,
      );
    }
    raw = obj;
    const r = raw as unknown as Record<string, unknown>;
    const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
    switch (original.kind) {
      case 'text': {
        const next = { ...original, value: str(r.value, original.value) };
        const style = 'style' in r ? cleanStyle(r.style, original.style) : original.style;
        if (style) next.style = style;
        else delete next.style;
        return next;
      }
      case 'button':
        return { ...original, label: str(r.label, original.label), href: str(r.href, original.href) };
      case 'icon':
        return (ICON_NAMES as readonly string[]).includes(r.name as string)
          ? { ...original, name: r.name as IconName }
          : original;
      case 'lineart': {
        if (!(LINEART_NAMES as readonly string[]).includes(r.name as string) || r.name === original.name) return original;
        // A built-in drawing picked: the PM's own one (if any) makes way for it.
        const { art: _own, ...rest } = original;
        return { ...rest, name: r.name as (typeof LINEART_NAMES)[number] };
      }
      case 'image': {
        const frame =
          r.frame === 'none' || sceneOf(r.frame as string, original.mockup)
            ? (r.frame as typeof original.frame)
            : r.frame === 'phone' || r.frame === 'laptop'
              ? (`scene:${DEVICE_SCENES.find((d) => d.device === r.frame)!.id}` as typeof original.frame)
              : original.frame;
        const src = typeof r.src === 'string' && /^https?:\/\//.test(r.src) ? r.src : original.src;
        return {
          ...original,
          src,
          frame,
          alt: str(r.alt, original.alt),
          href: typeof r.href === 'string' ? r.href : original.href,
        };
      }
      case 'shape': {
        // Shapes: only the colors may change.
        const color = (v: unknown, fallback: string | undefined) =>
          typeof v === 'string' && /^(#[0-9a-f]{3,8}|accent|fg|)$/i.test(v) ? v : fallback;
        return {
          ...original,
          fill: color(r.fill, original.fill) ?? original.fill,
          stroke: color(r.stroke, original.stroke),
        };
      }
      case 'table': {
        // Words and rows / columns; the look stays the PM's.
        const rows = Array.isArray(r.rows)
          ? (r.rows as unknown[])
              .slice(0, 30)
              .filter(Array.isArray)
              .map((row) => (row as unknown[]).slice(0, 12).map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c).slice(0, 400) : '')))
          : original.rows;
        return { ...original, rows: rows.length ? rows : original.rows };
      }
      case 'chart': {
        const TYPES = ['column', 'bar', 'line', 'area', 'donut', 'pie'];
        const labels = Array.isArray(r.labels)
          ? (r.labels as unknown[]).slice(0, 24).map((l) => String(l ?? '').slice(0, 60))
          : original.labels;
        const series = Array.isArray(r.series)
          ? (r.series as unknown[])
              .slice(0, 6)
              .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
              .map((x, i) => ({
                name: str(x.name, original.series[i]?.name ?? `Series ${i + 1}`).slice(0, 60),
                values: Array.isArray(x.values)
                  ? (x.values as unknown[]).slice(0, 24).map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0))
                  : (original.series[i]?.values ?? []),
                ...(original.series[i]?.color ? { color: original.series[i].color } : {}),
              }))
          : original.series;
        return {
          ...original,
          type: TYPES.includes(r.type as string) ? (r.type as typeof original.type) : original.type,
          labels,
          series: series.length ? series : original.series,
          prefix: typeof r.prefix === 'string' ? r.prefix.slice(0, 6) : original.prefix,
          suffix: typeof r.suffix === 'string' ? r.suffix.slice(0, 6) : original.suffix,
        };
      }
      case 'embed':
        return {
          ...original,
          autoplay: typeof r.autoplay === 'boolean' ? r.autoplay : original.autoplay,
          loop: typeof r.loop === 'boolean' ? r.loop : original.loop,
        };
      case 'widget': {
        // Its content only (the data block, in the shape its code reads); the code itself changes through "rebuild".
        if (original.preset) {
          const preset = cleanPreset({ kind: original.preset.kind, data: r.data });
          return preset && r.data ? { ...original, preset } : original;
        }
        const now = readWidgetData(original.html);
        if (!now || !r.data) return original;
        return { ...original, html: writeWidgetData(original.html, fitWidgetData(now, r.data) as WidgetDataObject) };
      }
    }
  }
}

export interface FindScreenRequest {
  /** data: URL of the photo, at most 1568 px on its long side. */
  image: string;
  width: number;
  height: number;
}
export interface FindScreenResult {
  found: boolean;
  /** Every screen, largest first. Corners as fractions of the photo: top-left, top-right, bottom-right, bottom-left
   *  of the screen as the device is held. */
  screens: { device: MockupDevice; quad: [number, number][] }[];
  note?: string;
}

const FIND_SCREEN_SYSTEM = `You find the display screens of devices (phones, tablets, laptops, desktop monitors, watches) in a product photo, so a
designer can lay their own picture onto that screen.

Give the four corners of the screen's visible display area: the lit / glass area where content shows, inside the
bezel. Not the outer edge of the device, not the bezel, not a reflection. If the screen has rounded corners, give
where its straight edges would meet (the corner of the rectangle that contains the rounded screen).

Name the corners as the screen is meant to be read: topLeft is the top-left of the content as a person using the
device would see it, so for a phone lying turned or a laptop seen from an angle, follow the device, not the photo.
The screen may be tilted or in perspective: then the four corners are not a rectangle, give each one where it is.

Be precise: look at each edge of the screen and place each corner exactly on it, in the pixel coordinates you were
given. If there are several devices (a laptop and a phone side by side), give every screen, one entry each. Skip
screens that are tiny, mostly hidden or seen from behind. If there is no device screen in the photo, answer an empty
list and say what you see in note (one short sentence); otherwise note may stay empty.
device: what kind of device each screen belongs to.`;

/** A new element's place on the slide, in % (kept on the slide, sensible minimum size). */
function slideBox(raw: Record<string, unknown> | undefined): { x: number; y: number; w: number; h: number } {
  const n = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const w = Math.min(92, Math.max(15, n(raw?.w, 50)));
  const h = Math.min(92, Math.max(15, n(raw?.h, 60)));
  const x = Math.min(100 - w, Math.max(0, n(raw?.x, (100 - w) / 2)));
  const y = Math.min(100 - h, Math.max(0, n(raw?.y, (100 - h) / 2)));
  const r = (v: number) => Math.round(v * 10) / 10;
  return { x: r(x), y: r(y), w: r(w), h: r(h) };
}

/** Element boxes in % from the editor, only for paths Claude sees, rounded. */
function cleanLayout(raw: EditSlideRequest['layout'], input: Record<string, DeckElement>) {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const [path, b] of Object.entries(raw).slice(0, 300)) {
    if (!input[path] || !b || typeof b !== 'object') continue;
    const v = [b.x, b.y, b.w, b.h].map((x) => Math.round(Number(x)));
    if (v.every(Number.isFinite)) out[path] = { x: v[0], y: v[1], w: v[2], h: v[3] };
  }
  return out;
}
