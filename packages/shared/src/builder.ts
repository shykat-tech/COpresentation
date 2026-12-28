/**
 * Deck builder: client research and generation jobs. Shared by the web wizard and the API.
 */
import type { Deck, DeckClient, Relationship, ServiceLine } from './deck';

export type ResearchDepth = 'quick' | 'focused' | 'deep';

export interface ResearchSource {
  title: string;
  url: string;
}

export interface ClientResearch {
  depth: ResearchDepth;
  /** What the company is and does, 2–4 sentences. */
  summary: string;
  businessLines: string[];
  audiences: string[];
  competitors: { name: string; website?: string; note: string }[];
  /** What works and what doesn't on the client's current website. */
  websiteStrengths: string[];
  websiteIssues: string[];
  opportunities: string[];
  keyFacts: string[];
  /** What the PM asked the research to focus on or already knew (wizard → Research), as given. */
  context?: string;
  sources: ResearchSource[];
  createdAt: string;
}

export interface SiteInspection {
  title: string;
  description: string;
  brandColor?: string;
  logoUrl?: string;
}

export interface BuilderInput {
  client: DeckClient;
  relationship: Relationship;
  services: ServiceLine[];
  brandColor?: string;
  /** The client's own words: email, RFP or requirements. */
  brief: string;
  /** PM notes: deadline, budget range, anything else. */
  notes: string;
  /** The template whose design the new deck takes (unset = the house template's, i.e. the sample deck as is). */
  templateId?: string;
  /** 'ai' = no template: Claude designs the look for this client (`designHint` = the PM's wishes, optional). */
  design?: 'template' | 'ai';
  designHint?: string;
  /** Files from the client (filled-in forms, RFPs, requirement sheets), as Claude read them. */
  files?: BriefFile[];
}

/** One file the client sent back, read by Claude once on upload (`POST /builder/files`). */
export interface BriefFile {
  id: string;
  name: string;
  /** What kind of file it was: pdf, image, word, sheet, slides, text. */
  kind: string;
  size: number;
  /** One line: what the file is. */
  summary: string;
  /** Everything it says the client wants, as markdown (questions with the client's answers). */
  text: string;
}

export const BRIEF_FILES_MAX = 10;
export const BRIEF_FILE_BYTES = 20 * 1024 * 1024;
export const BRIEF_FILE_TEXT_MAX = 16000;
/** What the Brief step's file picker takes. */
export const BRIEF_FILE_ACCEPT =
  '.pdf,.docx,.xlsx,.pptx,.odt,.ods,.txt,.md,.csv,.json,.rtf,.html,.htm,.png,.jpg,.jpeg,.webp,.gif';

/** Files from the client as one block of context for the AI (and for the deck's saved brief). */
export function briefFilesText(files: BriefFile[] | undefined, max = 40000): string {
  if (!files?.length) return '';
  let out = '';
  for (const f of files) {
    const part = `### ${f.name}${f.summary ? ` · ${f.summary}` : ''}\n${f.text}\n\n`;
    if (out.length + part.length > max) {
      out += `### ${f.name}\n(left out: too long)\n\n`;
      continue;
    }
    out += part;
  }
  return out.trim();
}

export type JobStepStatus = 'waiting' | 'running' | 'done' | 'failed' | 'skipped';

export interface JobStep {
  key: string;
  label: string;
  status: JobStepStatus;
  detail?: string;
}

export interface BuildJob {
  id: string;
  kind: 'research' | 'generate' | 'regenerate' | 'import';
  status: 'running' | 'done' | 'failed';
  steps: JobStep[];
  error?: string;
  research?: ClientResearch;
  deckId?: string;
  /** Import into an open deck (Replace the deck): the deck read from the file. Nothing is saved; the editor takes it. */
  deck?: Deck;
  /** Import: what came in differently from the original, for the PM. */
  notes?: string[];
  startedAt: string;
}

/** AI-suggested budget rows for the Timeline & budget slide; the PM reviews and edits them. */
export interface BudgetSuggestion {
  rows: { item: string; days: number; cost: number }[];
  /** One or two sentences on the assumptions behind the numbers. */
  note: string;
}

// ---------- generate again ----------

/** Ids of the template slides the builder writes for each client (the rest are COdesign's own). */
export const GENERATED_SLIDE_IDS = [
  's-cover',
  's-about',
  's-div-1',
  's-brief',
  's-tone',
  's-build',
  's-div-3',
  's-sitemap',
  's-tech',
  's-budget',
] as const;

export type RegenTone = 'formal' | 'friendly' | 'bold' | 'concise' | 'premium';

export const REGEN_TONES: { id: RegenTone; name: string; desc: string; prompt: string }[] = [
  { id: 'formal', name: 'Formal', desc: 'Corporate, measured', prompt: 'Formal and corporate: measured, precise, no slang.' },
  { id: 'friendly', name: 'Friendly', desc: 'Warm, human', prompt: 'Warm and friendly: human, approachable, still professional.' },
  { id: 'bold', name: 'Bold', desc: 'Confident, punchy', prompt: 'Bold and confident: punchy headlines, strong verbs, short lines.' },
  { id: 'concise', name: 'Concise', desc: 'Fewer words', prompt: 'Very concise: the fewest words that still say it; cut every filler.' },
  { id: 'premium', name: 'Premium', desc: 'Refined, luxury', prompt: 'Refined and premium: elegant, understated, quietly luxurious.' },
];

/**
 * What a PM wants changed when generating a deck again (top bar → Regenerate). Every look field is optional:
 * unset = keep the deck's own. The text is rewritten only when `rewrite` is on.
 */
export interface RegeneratePrefs {
  /** Rewrite the client-specific slides with Claude (otherwise only the look changes). */
  rewrite: boolean;
  tone?: RegenTone;
  /** Write the deck anew in this template (its slides replace the deck's; needs `rewrite`). */
  templateId?: string;
  /** Free-form instructions for the rewrite ("shorter", "focus on mobile", …). */
  instructions?: string;
  brandColor?: string;
  /** Page theme for the whole deck: slides forced to dark / light follow it. */
  base?: import('./deck').ThemeBase;
  /** The style layer ordinary slides use. */
  layer?: import('./deck').StyleLayer;
  /** Background scene on every slide (custom scenes are kept). */
  scene?: Exclude<import('./deck').ScenePreset, 'custom'>;
  /** Highlights, glows and line art: neutral or the brand color. */
  accent?: import('./deck').AccentMode;
  /** Heading / text fonts (library ids; unset ids = the default pair). */
  fonts?: { display?: string; body?: string };
}

const HEX = /^#[0-9a-f]{6}$/i;

/** Keep only well-formed preferences (the API's body check; the web dialog sends the same shape). */
export function cleanRegenPrefs(raw: unknown): RegeneratePrefs {
  const p = (raw ?? {}) as Record<string, unknown>;
  const pick = <T extends string>(v: unknown, list: readonly T[]) => (list.includes(v as T) ? (v as T) : undefined);
  const id = (v: unknown) => (typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v) ? v : undefined);
  const fonts = p.fonts && typeof p.fonts === 'object' ? (p.fonts as Record<string, unknown>) : null;
  return {
    rewrite: p.rewrite === true,
    templateId: typeof p.templateId === 'string' && /^[a-z0-9-]{1,80}$/i.test(p.templateId) ? p.templateId : undefined,
    tone: pick(p.tone, REGEN_TONES.map((t) => t.id)),
    instructions: typeof p.instructions === 'string' ? p.instructions.trim().slice(0, 2000) || undefined : undefined,
    brandColor: typeof p.brandColor === 'string' && HEX.test(p.brandColor) ? p.brandColor : undefined,
    base: pick(p.base, ['dark', 'light'] as const),
    layer: pick(p.layer, ['regular', 'premium', 'immersive'] as const),
    scene: pick(p.scene, ['aurora', 'silk', 'mesh', 'drift', 'halo'] as const),
    accent: pick(p.accent, ['neutral', 'brand'] as const),
    fonts: fonts ? { display: id(fonts.display), body: id(fonts.body) } : undefined,
  };
}

/** The preferences' look applied to a deck (colors, pages, style, background, fonts). Text is left alone. */
export function applyRegenLook(deck: import('./deck').Deck, prefs: RegeneratePrefs): import('./deck').Deck {
  const theme = { ...deck.theme };
  if (prefs.brandColor) theme.brand = { ...theme.brand, primary: prefs.brandColor };
  if (prefs.base) theme.base = prefs.base;
  if (prefs.layer) {
    const layers = Array.from(new Set<import('./deck').StyleLayer>(['regular', ...theme.layers, prefs.layer]));
    theme.layers = layers;
    theme.defaultLayer = prefs.layer;
  }
  if (prefs.fonts) {
    const { display, body } = prefs.fonts;
    theme.fonts = display || body ? { display, body } : undefined;
  }
  const slides = deck.slides.map((s) => {
    let next = s;
    // One page theme for the deck: slides forced to the other one follow it (brand / custom colors stay).
    if (prefs.base && (s.surface === 'dark' || s.surface === 'light')) next = { ...next, surface: 'deck' };
    if (prefs.scene && s.scene.preset !== 'custom') next = { ...next, scene: { ...next.scene, preset: prefs.scene } };
    if (prefs.accent) next = { ...next, accent: prefs.accent };
    return next;
  });
  return { ...deck, theme, slides };
}

/** Any look change asked for. */
export function hasRegenLook(prefs: RegeneratePrefs): boolean {
  return Boolean(prefs.brandColor || prefs.base || prefs.layer || prefs.scene || prefs.accent || prefs.fonts);
}
