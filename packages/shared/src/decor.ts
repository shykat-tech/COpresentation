import type { BlockType, Content, ContentNode, DeckElement, IconName, ShapeKind, TextRole } from './deck';

/**
 * Template decorations as elements: the COdesign mark, rules and dashes, fixed labels ("They ask",
 * "Recommended", table headings), item numbers and the slide footer. Blocks draw them from content
 * key `deco` like any other element, so they can be selected, moved, restyled, hidden or replaced.
 *
 * Slides don't store them until a PM changes one: `withDecor` fills in the defaults for rendering and
 * editing, `stripDecor` drops every decoration still equal to its default before saving. So the
 * defaults can improve later and old decks pick them up.
 *
 * Texts may hold `{tokens}`, filled in when drawn: {client} (client name), {n} (slide number),
 * {i} (item number, e.g. "01"), and block values like {currency}, {vat}, {subtotal}, {total}.
 * Typing over a token turns it into plain text.
 */
export const DECO_KEY = 'deco';

const text = (value: string, role: TextRole = 'label'): DeckElement => ({ kind: 'text', role, value });
const mark = (alt = 'COdesign logo'): DeckElement => ({ kind: 'image', src: '', alt, frame: 'none' });
const shape = (s: ShapeKind): DeckElement => ({ kind: 'shape', shape: s, fill: '' });
const icon = (name: IconName): DeckElement => ({ kind: 'icon', name });

/** On every slide (the footer). */
const COMMON: Record<string, DeckElement> = {
  footLabel: text('{client} × COdesign'),
  footNum: text('{n}'),
};

const BY_BLOCK: Partial<Record<BlockType, Record<string, DeckElement>>> = {
  cover: { mark: mark(), rule: shape('line') },
  divider: { rule: shape('line') },
  brandHero: { mark: mark(), dot: shape('circle') },
  services: { dash: shape('line') },
  clientele: { intlLabel: text('International', 'eyebrow'), localLabel: text('Local', 'eyebrow') },
  brief: {
    askLabel: text('They ask', 'eyebrow'),
    landLabel: text('They land on', 'eyebrow'),
    wantLabel: text('We want them to', 'eyebrow'),
  },
  whatWeBuild: { badge: text('Recommended') },
  caseStudy: { mark: mark() },
  references: { moreLabel: text('Also picked') },
  sitemap: { root: text('Home', 'subtitle') },
  workflow: { phaseNum: text('{i}') },
  terms: { termNum: text('{i}') },
  budget: {
    colItem: text('Item'),
    colDays: text('Working days'),
    colCost: text('Total cost ({currency})'),
    subtotalLabel: text('Subtotal'),
    subtotal: text('{subtotal}'),
    totalLabel: text('Total (with {vat}% VAT)'),
    totalDays: text('–'),
    total: text('{total}'),
  },
  contact: { mark: mark(), emailIcon: icon('mail'), phoneIcon: icon('phone'), addressIcon: icon('map-pin') },
};

/** The decorations a block draws, by key under `deco`, with their default look. */
export function decorDefaults(block: BlockType): Record<string, DeckElement> {
  return { ...COMMON, ...BY_BLOCK[block] };
}

/** Fill `{tokens}` in a decoration text. Unknown tokens stay as typed. */
export function fillTokens(value: string, vars: Record<string, string | number | undefined>): string {
  if (!value.includes('{')) return value;
  return value.replace(/\{(\w+)\}/g, (all, k: string) => (vars[k] !== undefined ? String(vars[k]) : all));
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** Content with every decoration the block draws (stored ones as changed, the rest as defaults). */
export function withDecor(content: Content, block: BlockType): Content {
  const defaults = decorDefaults(block);
  const stored = content[DECO_KEY];
  const own = stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Content) : {};
  const deco: Content = {};
  for (const [k, el] of Object.entries(defaults)) deco[k] = own[k] ?? el;
  // Keep anything stored that this block no longer draws (harmless, and survives a block change back).
  for (const [k, v] of Object.entries(own)) if (!(k in deco)) deco[k] = v;
  return { ...content, [DECO_KEY]: deco };
}

/** Content as stored: decorations still equal to their default are left out. */
export function stripDecor(content: Content, block: BlockType): Content {
  const stored = content[DECO_KEY];
  if (stored === undefined) return content;
  const { [DECO_KEY]: _deco, ...rest } = content;
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return rest;
  const defaults = decorDefaults(block);
  const kept: Record<string, ContentNode> = {};
  for (const [k, v] of Object.entries(stored as Content)) if (!same(v, defaults[k])) kept[k] = v;
  return Object.keys(kept).length ? { ...rest, [DECO_KEY]: kept } : rest;
}

/** Whether a path points at a template decoration. */
export const isDecorPath = (path: string) => path === DECO_KEY || path.startsWith(`${DECO_KEY}.`);
