/**
 * Logo library: the logos of COdesign's clients (the "Trusted by" wall, a client's lockup on a cover, case studies…).
 * Each logo has a version for light pages and one for dark pages. A picture in a deck links to a logo
 * (`ImageElement.logo`, a copy of the library entry): the slide shows the version for its tone, and the API refreshes
 * the copy whenever it serves the deck, so fixing a logo in the library fixes it in every deck.
 */
import type { Content, ContentNode, Deck, ImageElement, TextElement } from './deck';
import { walkElements } from './edit';

export const LOGO_SCOPES = ['local', 'international'] as const;
export type LogoScope = (typeof LOGO_SCOPES)[number];

export interface LogoItem {
  id: string;
  /** The client, e.g. "Bata Global". */
  name: string;
  /** Picture for light pages (dark ink). */
  onLight: string;
  /** Picture for dark pages (light ink). Empty = the light one (the slide may still tint it). */
  onDark: string;
  industry: string;
  scope: LogoScope;
  tags: string[];
  url: string;
  addedBy: string;
  addedById?: string;
  createdAt: string;
  updatedAt: string;
}

export type LogoInput = Partial<Pick<LogoItem, 'name' | 'onLight' | 'onDark' | 'industry' | 'scope' | 'tags' | 'url'>>;

/** What a deck picture keeps of the library logo it links to. */
export interface LogoLink {
  id: string;
  name?: string;
  onLight?: string;
  onDark?: string;
}

export function logoLink(l: LogoItem): LogoLink {
  return {
    id: l.id,
    name: l.name,
    ...(l.onLight ? { onLight: l.onLight } : {}),
    ...(l.onDark ? { onDark: l.onDark } : {}),
  };
}

/**
 * The library logo a picture is still linked to: only while its `src` is the library copy (another picture uploaded,
 * pasted or picked in its place ends the link, whatever else the element kept).
 */
export function linkedLogo(el: Pick<ImageElement, 'src' | 'logo'>): LogoLink | undefined {
  const l = el.logo;
  return l?.id && el.src && (el.src === l.onLight || el.src === l.onDark) ? l : undefined;
}

/** The picture a linked logo shows on a page of this tone (falls back to the other version, then to `src`). */
export function logoSrc(el: Pick<ImageElement, 'src' | 'logo'>, tone: 'dark' | 'light'): string {
  const l = linkedLogo(el);
  if (!l) return el.src;
  return (tone === 'dark' ? l.onDark || l.onLight : l.onLight || l.onDark) || el.src;
}

/** A picture element linked to a library logo. `src` keeps the light-page version for anything that reads only src. */
export function logoImage(l: LogoItem, base?: ImageElement): ImageElement {
  const src = l.onLight || l.onDark;
  return {
    ...(base ?? { kind: 'image', frame: 'none' }),
    kind: 'image',
    src,
    alt: `${l.name} logo`,
    frame: base?.frame ?? 'none',
    logo: logoLink(l),
    crop: undefined,
  } as ImageElement;
}

/** A client on the Clientele slide, linked to the library. */
export function logoClient(l: LogoItem): Content {
  const name: TextElement = { kind: 'text', role: 'label', value: l.name };
  return { name, logo: logoImage(l) } as unknown as Content;
}

/** Every logo id a deck links to. */
export function deckLogoIds(deck: Deck): string[] {
  const ids = new Set<string>();
  for (const s of deck.slides)
    walkElements(s.content as ContentNode, (el) => {
      if (el.kind === 'image' && linkedLogo(el)) ids.add(el.logo!.id);
    });
  return [...ids];
}

/**
 * Bring every linked picture up to date with the library (in place). Logos deleted from the library keep their last
 * copy, so a deck never breaks. Returns whether anything changed.
 */
export function refreshLogoLinks(deck: Deck, logos: LogoItem[]): boolean {
  if (!logos.length) return false;
  const byId = new Map(logos.map((l) => [l.id, l]));
  let changed = false;
  for (const s of deck.slides)
    walkElements(s.content as ContentNode, (el) => {
      if (el.kind !== 'image' || !linkedLogo(el)) return;
      const l = byId.get(el.logo!.id);
      if (!l) return;
      const next = logoLink(l);
      const src = l.onLight || l.onDark || el.src;
      if (JSON.stringify(next) === JSON.stringify(el.logo) && src === el.src) return;
      el.logo = next;
      el.src = src;
      changed = true;
    });
  return changed;
}

/** Logos ranked for a client in this industry: same industry first, then by name. */
export function logosFor(logos: LogoItem[], industry: string): LogoItem[] {
  const want = industry.trim().toLowerCase();
  const words = want.split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const score = (l: LogoItem) => {
    const hay = [l.industry, ...l.tags].join(' ').toLowerCase();
    if (want && l.industry.toLowerCase() === want) return 3;
    if (words.some((w) => hay.includes(w))) return 2;
    return 0;
  };
  return logos
    .filter((l) => l.onLight || l.onDark)
    .map((l) => ({ l, s: score(l) }))
    .sort((a, b) => b.s - a.s || a.l.name.localeCompare(b.l.name))
    .map((x) => x.l);
}

/** How many logos the deck builder puts on the Clientele slide, per group. */
export const CLIENTELE_FILL = { local: 12, international: 6 } as const;

/**
 * The deck builder: the Clientele slide's walls from the library, clients in the prospect's industry first.
 * A group without library logos keeps what the template had. Returns the deck unchanged when the library is empty.
 */
export function withLibraryClients(deck: Deck, logos: LogoItem[], industry: string): Deck {
  const ranked = logosFor(logos, industry);
  if (!ranked.length) return deck;
  return {
    ...deck,
    slides: deck.slides.map((s) => {
      if (s.block !== 'clientele') return s;
      const content = { ...s.content };
      for (const scope of LOGO_SCOPES) {
        const pick = ranked.filter((l) => l.scope === scope).slice(0, CLIENTELE_FILL[scope]);
        if (pick.length) content[scope] = pick.map(logoClient) as unknown as ContentNode;
      }
      return { ...s, content };
    }),
  };
}

/** A client on the clientele slide that shows nothing: what its tile draws (the logo, else the name) is switched off. */
export function clientOff(client: unknown): boolean {
  const c = (client ?? {}) as { name?: { hidden?: boolean }; logo?: { src?: string; hidden?: boolean } };
  const shown = c.logo?.src ? c.logo : c.name;
  return !shown || !!shown.hidden;
}
