/** Team features: brand kits, comments, review / approval, share links with viewer analytics, live presence. */

// ---------- Brand kits ----------

export interface BrandColor {
  name: string;
  hex: string;
}
export interface BrandLogo {
  name: string;
  src: string;
}
export interface BrandKit {
  id: string;
  name: string;
  /** First color = the brand color applied to decks. */
  colors: BrandColor[];
  /** Font ids from FONTS. */
  fonts: { display?: string; body?: string };
  /** First logo = the client logo applied to decks. */
  logos: BrandLogo[];
  addedBy: string;
  addedById?: string;
  createdAt: string;
  updatedAt: string;
}
export type BrandKitInput = Partial<Pick<BrandKit, 'name' | 'colors' | 'fonts' | 'logos'>>;

// ---------- Comments ----------

export interface DeckComment {
  id: string;
  deckId: string;
  slideId: string;
  /** Pin on the slide, % of its width / height; unset = about the whole slide. */
  x?: number;
  y?: number;
  body: string;
  author: string;
  authorId?: string;
  resolved: boolean;
  /** A reply: the thread's first comment. */
  parentId?: string;
  createdAt: string;
}
export interface CommentInput {
  slideId: string;
  x?: number;
  y?: number;
  body: string;
  parentId?: string;
}

/** People mentioned with @Name in a comment body (names as typed, matched against the team list). */
export function mentionsIn(body: string, names: string[]): string[] {
  const lower = body.toLowerCase();
  return names.filter((n) => n && lower.includes(`@${n.toLowerCase()}`));
}

// ---------- Review / approval ----------

export type ReviewStatus = 'draft' | 'review' | 'changes' | 'approved';
export interface DeckReview {
  status: ReviewStatus;
  /** Who set the status, and when. */
  by?: string;
  byId?: string;
  at?: string;
  /** Asked to review (a teammate's name), for status 'review'. */
  reviewer?: string;
  note?: string;
}
export const REVIEW_LABEL: Record<ReviewStatus, string> = {
  draft: 'Draft',
  review: 'In review',
  changes: 'Changes asked',
  approved: 'Approved',
};

// ---------- Share links + viewer analytics ----------

export interface ShareLink {
  id: string;
  deckId: string;
  /** The public address is /p/<token>. */
  token: string;
  label: string;
  active: boolean;
  createdBy: string;
  createdAt: string;
  /** Filled by the list endpoint. */
  views?: number;
  lastViewAt?: string;
}

/** One visit's slide time, sent by the viewer page (POST /share/:token/views). */
export interface ViewEvent {
  /** Random id per visit (one browser tab). */
  session: string;
  slideId: string;
  /** Time on the slide in this report, ms. */
  ms: number;
}

export interface LinkStats {
  link: ShareLink;
  visits: number;
  /** Total time watched, ms. */
  totalMs: number;
  slides: { slideId: string; label: string; ms: number; visits: number }[];
  recent: { session: string; at: string; ms: number; slides: number }[];
}

/** Everyone who read one deck, all its share links together (Client views page). */
export interface DeckViews {
  links: number;
  visits: number;
  totalMs: number;
  /** When the first link was made. */
  sentAt?: string;
  lastAt?: string;
  slides: { slideId: string; label: string; block?: string; ms: number; visits: number }[];
  /** One per share link, the last to read first. `longest` = the slide it spent most time on. */
  readers: { linkId: string; label: string; visits: number; ms: number; lastAt?: string; longest?: string }[];
}

/** A deck a client has a link to: the "Clients are reading" list on Home, newest first. */
export interface ClientRead {
  deckId: string;
  title: string;
  client: string;
  stage: import('./deck').DeckStage;
  sentAt: string;
  /** Unset = nobody has opened it yet. */
  lastAt?: string;
  visits: number;
  ms: number;
  longest?: string;
}

// ---------- Live presence (Supabase Realtime) ----------

export interface PresenceUser {
  id: string;
  name: string;
  /** Avatar color. */
  color: string;
  /** Slide open in their editor. */
  slideId?: string;
  /** Element selected (path), for "X is editing this". */
  path?: string;
  at: number;
  /** One per open editor tab (the same person may have two). */
  session: string;
}

const PRESENCE_COLORS = ['#f5c66b', '#60a5fa', '#f472b6', '#4ade80', '#a78bfa', '#fb923c', '#2dd4bf', '#f87171'];
/** A steady avatar color per person. */
export function presenceColor(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return PRESENCE_COLORS[Math.abs(h) % PRESENCE_COLORS.length];
}

/**
 * Three-way merge of a deck, slide by slide: `base` = the version both sides started from, `mine` = this editor's,
 * `theirs` = what a teammate saved meanwhile. A slide (or deck-level field) changed here keeps this editor's version,
 * anything else takes theirs, so two people on different slides never overwrite each other. Same slide on both
 * sides: this editor wins (the save that comes later).
 */
export function mergeDecks<D extends { slides: { id: string }[] }>(base: D, mine: D, theirs: D): D {
  const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
  type S = D['slides'][number];
  const byId = (d: D) => new Map<string, S>(d.slides.map((s) => [s.id, s]));
  const b = byId(base);
  const m = byId(mine);
  const t = byId(theirs);
  const pick = (id: string): S | undefined => {
    const was = b.get(id);
    if (!was) return m.get(id) ?? t.get(id); // added on one side
    const now = m.get(id);
    if (!now || !same(now, was)) return now; // changed or removed here
    return t.get(id); // untouched here: theirs (removed there = gone)
  };
  const ids = (d: D) => d.slides.map((s) => s.id);
  const mineReordered = !same(ids(base).filter((id) => m.has(id)), ids(mine).filter((id) => b.has(id)));
  const first = mineReordered ? ids(mine) : ids(theirs);
  const rest = (mineReordered ? ids(theirs) : ids(mine)).filter((id) => !first.includes(id) && !b.has(id));
  const order = [...first, ...rest];
  const out = { ...theirs } as D;
  for (const k of Object.keys(mine) as (keyof D)[]) {
    if (k === 'slides') continue;
    if (!same(mine[k], base[k])) out[k] = mine[k];
  }
  out.slides = order.map(pick).filter((s): s is S => !!s) as D['slides'];
  return out;
}
