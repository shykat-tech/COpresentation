import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  FONTS,
  clientDeck,
  deckStage,
  normalizeDeck,
  type BrandKit,
  type BrandKitInput,
  type ClientRead,
  type CommentInput,
  type Deck,
  type DeckComment,
  type DeckViews,
  type LinkStats,
  type ShareLink,
  type ViewEvent,
} from '@pm-deck/shared';
import { Actor, type ActorRef } from '../common/actor';
import { Public } from '../auth/auth.module';
import { SupabaseService } from '../supabase/supabase.service';
import { DecksModule } from '../decks/decks.module';
import { DecksService } from '../decks/decks.service';
import { storeError } from '../common/store-error';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX = /^#[0-9a-f]{6}$/i;
const FONT_IDS = new Set(FONTS.map((f) => f.id));

/** Shared by the services here: the database, or a clear message when Supabase isn't set up. */
@Injectable()
export class CollabDb {
  constructor(private readonly supabase: SupabaseService) {}
  get on() {
    return this.supabase.configured;
  }
  get db() {
    if (!this.supabase.configured) throw new ServiceUnavailableException('This isn’t available: the server has no database. An admin needs to connect Supabase (SUPABASE_URL).');
    return this.supabase.db;
  }
  fail(what: string, message?: string): never {
    throw storeError(what, message);
  }
}

// ---------- Brand kits ----------

interface KitRow {
  id: string;
  name: string;
  colors: BrandKit['colors'];
  fonts: BrandKit['fonts'];
  logos: BrandKit['logos'];
  added_by: string;
  added_by_id: string | null;
  created_at: string;
  updated_at: string;
}

export function cleanKit(input: BrandKitInput): Partial<KitRow> {
  const out: Partial<KitRow> = {};
  if (input.name !== undefined) out.name = String(input.name).trim().slice(0, 80);
  if (input.colors !== undefined) {
    if (!Array.isArray(input.colors)) throw new BadRequestException('colors must be a list');
    out.colors = input.colors
      .filter((c) => c && typeof c.hex === 'string' && HEX.test(c.hex))
      .slice(0, 16)
      .map((c) => ({ name: String(c.name ?? '').slice(0, 40), hex: c.hex.toLowerCase() }));
  }
  if (input.fonts !== undefined) {
    const f = input.fonts ?? {};
    out.fonts = {
      ...(f.display && FONT_IDS.has(f.display) ? { display: f.display } : {}),
      ...(f.body && FONT_IDS.has(f.body) ? { body: f.body } : {}),
    };
  }
  if (input.logos !== undefined) {
    if (!Array.isArray(input.logos)) throw new BadRequestException('logos must be a list');
    out.logos = input.logos
      .filter((l) => l && typeof l.src === 'string' && /^https?:\/\//i.test(l.src))
      .slice(0, 8)
      .map((l) => ({ name: String(l.name ?? '').slice(0, 40), src: l.src.slice(0, 2000) }));
  }
  return out;
}

const toKit = (r: KitRow): BrandKit => ({
  id: r.id,
  name: r.name,
  colors: r.colors ?? [],
  fonts: r.fonts ?? {},
  logos: r.logos ?? [],
  addedBy: r.added_by,
  ...(r.added_by_id ? { addedById: r.added_by_id } : {}),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

@Injectable()
export class BrandKitsService {
  constructor(private readonly c: CollabDb) {}

  async list(): Promise<BrandKit[]> {
    if (!this.c.on) return [];
    const { data, error } = await this.c.db.from('brand_kits').select('*').order('updated_at', { ascending: false }).limit(300);
    if (error) this.c.fail('load the brand kits', error.message);
    return (data as KitRow[]).map(toKit);
  }
}

@Controller('brand-kits')
export class BrandKitsController {
  constructor(
    private readonly c: CollabDb,
    private readonly kits: BrandKitsService,
  ) {}

  @Get()
  list(): Promise<BrandKit[]> {
    return this.kits.list();
  }

  @Post()
  async create(@Body() body: BrandKitInput, @Actor() actor: ActorRef): Promise<BrandKit> {
    const row = cleanKit(body ?? {});
    const { data, error } = await this.c.db
      .from('brand_kits')
      .insert({ name: 'Brand kit', colors: [], fonts: {}, logos: [], ...row, added_by: actor.name, added_by_id: actor.id })
      .select('*')
      .single();
    if (error) this.c.fail('save the brand kit', error.message);
    return toKit(data as KitRow);
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() body: BrandKitInput): Promise<BrandKit> {
    if (!UUID.test(id)) throw new NotFoundException('Brand kit not found');
    const { data, error } = await this.c.db
      .from('brand_kits')
      .update({ ...cleanKit(body ?? {}), updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) this.c.fail('save the brand kit', error.message);
    if (!data) throw new NotFoundException('Brand kit not found');
    return toKit(data as KitRow);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    if (!UUID.test(id)) throw new NotFoundException('Brand kit not found');
    const { error } = await this.c.db.from('brand_kits').delete().eq('id', id);
    if (error) this.c.fail('delete the brand kit', error.message);
    return { ok: true as const };
  }
}

// ---------- Comments ----------

interface CommentRow {
  id: string;
  deck_id: string;
  slide_id: string;
  x: number | null;
  y: number | null;
  body: string;
  author: string;
  author_id: string | null;
  resolved: boolean;
  parent_id: string | null;
  created_at: string;
}

const toComment = (r: CommentRow): DeckComment => ({
  id: r.id,
  deckId: r.deck_id,
  slideId: r.slide_id,
  ...(r.x !== null && r.y !== null ? { x: r.x, y: r.y } : {}),
  body: r.body,
  author: r.author,
  ...(r.author_id ? { authorId: r.author_id } : {}),
  resolved: r.resolved,
  ...(r.parent_id ? { parentId: r.parent_id } : {}),
  createdAt: r.created_at,
});

const pct = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : null);

@Controller('decks/:deckId/comments')
export class CommentsController {
  constructor(private readonly c: CollabDb) {}

  @Get()
  async list(@Param('deckId') deckId: string): Promise<DeckComment[]> {
    if (!this.c.on) return [];
    const { data, error } = await this.c.db
      .from('deck_comments')
      .select('*')
      .eq('deck_id', deckId)
      .order('created_at', { ascending: true })
      .limit(2000);
    if (error) this.c.fail('load comments', error.message);
    return (data as CommentRow[]).map(toComment);
  }

  @Post()
  async create(@Param('deckId') deckId: string, @Body() body: CommentInput, @Actor() actor: ActorRef): Promise<DeckComment> {
    const text = typeof body?.body === 'string' ? body.body.trim().slice(0, 4000) : '';
    if (!text) throw new BadRequestException('Write a comment first');
    if (typeof body.slideId !== 'string' || !body.slideId) throw new BadRequestException('slideId is required');
    if (body.parentId !== undefined && !UUID.test(body.parentId)) throw new BadRequestException('Bad parent comment');
    const x = pct(body.x);
    const y = pct(body.y);
    const { data, error } = await this.c.db
      .from('deck_comments')
      .insert({
        deck_id: deckId,
        slide_id: body.slideId.slice(0, 120),
        x: x !== null && y !== null ? x : null,
        y: x !== null && y !== null ? y : null,
        body: text,
        author: actor.name,
        author_id: actor.id,
        parent_id: body.parentId ?? null,
      })
      .select('*')
      .single();
    if (error) this.c.fail('save the comment', error.message);
    return toComment(data as CommentRow);
  }

  @Patch(':id')
  async update(
    @Param('deckId') deckId: string,
    @Param('id') id: string,
    @Body() body: { resolved?: boolean; body?: string },
  ): Promise<DeckComment> {
    if (!UUID.test(id)) throw new NotFoundException('Comment not found');
    const patch: Partial<CommentRow> = {};
    if (typeof body?.resolved === 'boolean') patch.resolved = body.resolved;
    if (typeof body?.body === 'string' && body.body.trim()) patch.body = body.body.trim().slice(0, 4000);
    const { data, error } = await this.c.db.from('deck_comments').update(patch).eq('id', id).eq('deck_id', deckId).select('*').maybeSingle();
    if (error) this.c.fail('save the comment', error.message);
    if (!data) throw new NotFoundException('Comment not found');
    return toComment(data as CommentRow);
  }

  @Delete(':id')
  async remove(@Param('deckId') deckId: string, @Param('id') id: string) {
    if (!UUID.test(id)) throw new NotFoundException('Comment not found');
    const { error } = await this.c.db.from('deck_comments').delete().eq('id', id).eq('deck_id', deckId);
    if (error) this.c.fail('delete the comment', error.message);
    return { ok: true as const };
  }
}

// ---------- Share links + viewer analytics ----------

interface LinkRow {
  id: string;
  deck_id: string;
  token: string;
  label: string;
  active: boolean;
  created_by: string;
  created_at: string;
}
interface ViewRow {
  link_id: string;
  session: string;
  slide_id: string;
  ms: number;
  first_at: string;
  last_at: string;
}

const toLink = (r: LinkRow, views?: ViewRow[]): ShareLink => {
  const mine = views?.filter((v) => v.link_id === r.id) ?? [];
  return {
    id: r.id,
    deckId: r.deck_id,
    token: r.token,
    label: r.label,
    active: r.active,
    createdBy: r.created_by,
    createdAt: r.created_at,
    ...(views ? { views: new Set(mine.map((v) => v.session)).size } : {}),
    ...(mine.length ? { lastViewAt: mine.reduce((a, v) => (v.last_at > a ? v.last_at : a), '') } : {}),
  };
};

/** Time per slide of some views, longest first. */
function timePerSlide(views: ViewRow[]) {
  const by = new Map<string, { ms: number; sessions: Set<string> }>();
  for (const v of views) {
    const s = by.get(v.slide_id) ?? { ms: 0, sessions: new Set<string>() };
    s.ms += Number(v.ms);
    // Two links are two readers, even if their visit ids were ever the same.
    s.sessions.add(`${v.link_id} ${v.session}`);
    by.set(v.slide_id, s);
  }
  return [...by.entries()].map(([slideId, s]) => ({ slideId, ms: s.ms, visits: s.sessions.size })).sort((a, b) => b.ms - a.ms);
}
const sumMs = (views: ViewRow[]) => views.reduce((a, v) => a + Number(v.ms), 0);
const visitsOf = (views: ViewRow[]) => new Set(views.map((v) => `${v.link_id} ${v.session}`)).size;
const lastOf = (views: ViewRow[]) => views.reduce<string | undefined>((a, v) => (!a || v.last_at > a ? v.last_at : a), undefined);

/** Making share links and reading their stats, for the routes here and for connected agents. */
@Injectable()
export class ShareService {
  constructor(
    private readonly c: CollabDb,
    private readonly decks: DecksService,
  ) {}

  async create(deckId: string, label: unknown, actor: ActorRef): Promise<ShareLink> {
    const deck = await this.decks.get(deckId); // 404 for an unknown deck
    const token = randomBytes(12).toString('base64url');
    const { data, error } = await this.c.db
      .from('share_links')
      .insert({
        deck_id: deckId,
        token,
        label: String(label ?? '').trim().slice(0, 80) || 'Client link',
        created_by: actor.name,
        created_by_id: actor.id,
      })
      .select('*')
      .single();
    if (error) this.c.fail('create the link', error.message);
    // The first link to a client is the moment a draft is sent.
    if (!deck.template && deckStage(deck) === 'draft') await this.decks.setStage(deckId, 'sent');
    return toLink(data as LinkRow, []);
  }

  /** Everyone who read the deck, all its links together. */
  async deckViews(deckId: string): Promise<DeckViews> {
    const deck = await this.decks.get(deckId);
    if (!this.c.on) return { links: 0, visits: 0, totalMs: 0, slides: [], readers: [] };
    const { data, error } = await this.c.db.from('share_links').select('*').eq('deck_id', deckId).order('created_at', { ascending: true });
    if (error) this.c.fail('load the views', error.message);
    const links = data as LinkRow[];
    if (!links.length) return { links: 0, visits: 0, totalMs: 0, slides: [], readers: [] };
    const { data: rows, error: e2 } = await this.c.db.from('share_views').select('*').in('link_id', links.map((l) => l.id)).limit(20000);
    if (e2) this.c.fail('load the views', e2.message);
    const views = (rows ?? []) as ViewRow[];
    const slideOf = new Map(deck.slides.map((s, i) => [s.id, { label: s.label, block: s.block as string, i }]));
    const lastAt = lastOf(views);
    return {
      links: links.length,
      visits: visitsOf(views),
      totalMs: sumMs(views),
      sentAt: links[0].created_at,
      ...(lastAt ? { lastAt } : {}),
      slides: timePerSlide(views)
        .map((s) => ({ ...s, label: slideOf.get(s.slideId)?.label ?? 'Removed slide', block: slideOf.get(s.slideId)?.block }))
        .sort((a, b) => (slideOf.get(a.slideId)?.i ?? 999) - (slideOf.get(b.slideId)?.i ?? 999)),
      readers: links
        .map((l) => {
          const mine = views.filter((v) => v.link_id === l.id);
          const last = lastOf(mine);
          const top = timePerSlide(mine)[0];
          const longest = top && slideOf.get(top.slideId)?.label;
          return { linkId: l.id, label: l.label, visits: visitsOf(mine), ms: sumMs(mine), ...(last ? { lastAt: last } : {}), ...(longest ? { longest } : {}) };
        })
        .sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? '')),
    };
  }
}

@Controller()
export class ShareController {
  constructor(
    private readonly c: CollabDb,
    private readonly decks: DecksService,
    private readonly share: ShareService,
  ) {}

  @Get('decks/:deckId/links')
  async list(@Param('deckId') deckId: string): Promise<ShareLink[]> {
    if (!this.c.on) return [];
    const { data, error } = await this.c.db.from('share_links').select('*').eq('deck_id', deckId).order('created_at', { ascending: false });
    if (error) this.c.fail('load share links', error.message);
    const links = data as LinkRow[];
    if (!links.length) return [];
    const { data: views } = await this.c.db
      .from('share_views')
      .select('link_id, session, last_at')
      .in(
        'link_id',
        links.map((l) => l.id),
      )
      .limit(20000);
    return links.map((l) => toLink(l, (views ?? []) as ViewRow[]));
  }

  @Post('decks/:deckId/links')
  create(@Param('deckId') deckId: string, @Body() body: { label?: string }, @Actor() actor: ActorRef): Promise<ShareLink> {
    return this.share.create(deckId, body?.label, actor);
  }

  /** Decks clients have a link to, the last read first ("Clients are reading" on Home). */
  @Get('client-reads')
  async reads(): Promise<ClientRead[]> {
    if (!this.c.on) return [];
    const { data, error } = await this.c.db.from('share_links').select('*').eq('active', true).order('created_at', { ascending: false }).limit(100);
    if (error) this.c.fail('load what clients read', error.message);
    const links = data as LinkRow[];
    if (!links.length) return [];
    const { data: rows, error: e2 } = await this.c.db
      .from('share_views')
      .select('*')
      .in('link_id', links.map((l) => l.id))
      .order('last_at', { ascending: false })
      .limit(5000);
    if (e2) this.c.fail('load what clients read', e2.message);
    const views = (rows ?? []) as ViewRow[];
    const decks = new Map((await this.decks.list()).map((d) => [d.id, d]));
    const found = [...new Set(links.map((l) => l.deck_id))]
      .flatMap((id) => {
        const deck = decks.get(id);
        if (!deck) return [];
        const own = links.filter((l) => l.deck_id === id);
        const seen = views.filter((v) => own.some((l) => l.id === v.link_id));
        const lastAt = lastOf(seen);
        const sentAt = own[own.length - 1].created_at;
        return [{ deck, seen, lastAt, sentAt, at: lastAt ?? sentAt }];
      })
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 4);
    return Promise.all(
      found.map(async ({ deck, seen, lastAt, sentAt }) => {
        const top = timePerSlide(seen)[0];
        const longest = top && (await this.decks.get(deck.id).catch(() => null))?.slides.find((s) => s.id === top.slideId)?.label;
        return {
          deckId: deck.id,
          title: deck.title,
          client: deck.client.name,
          stage: deckStage(deck),
          sentAt,
          ...(lastAt ? { lastAt } : {}),
          visits: visitsOf(seen),
          ms: sumMs(seen),
          ...(longest ? { longest } : {}),
        };
      }),
    );
  }

  /** Everyone who read the deck, all its links together. */
  @Get('decks/:deckId/views')
  deckViews(@Param('deckId') deckId: string): Promise<DeckViews> {
    return this.share.deckViews(deckId);
  }

  @Patch('decks/:deckId/links/:id')
  async update(@Param('deckId') deckId: string, @Param('id') id: string, @Body() body: { active?: boolean; label?: string }) {
    if (!UUID.test(id)) throw new NotFoundException('Link not found');
    const patch: Partial<LinkRow> = {};
    if (typeof body?.active === 'boolean') patch.active = body.active;
    if (typeof body?.label === 'string') patch.label = body.label.trim().slice(0, 80) || 'Client link';
    const { data, error } = await this.c.db.from('share_links').update(patch).eq('id', id).eq('deck_id', deckId).select('*').maybeSingle();
    if (error) this.c.fail('save the link', error.message);
    if (!data) throw new NotFoundException('Link not found');
    return toLink(data as LinkRow);
  }

  @Delete('decks/:deckId/links/:id')
  async remove(@Param('deckId') deckId: string, @Param('id') id: string) {
    if (!UUID.test(id)) throw new NotFoundException('Link not found');
    const { error } = await this.c.db.from('share_links').delete().eq('id', id).eq('deck_id', deckId);
    if (error) this.c.fail('delete the link', error.message);
    return { ok: true as const };
  }

  /** What viewers of one link watched: visits, time per slide, recent visits. */
  @Get('decks/:deckId/links/:id/stats')
  async stats(@Param('deckId') deckId: string, @Param('id') id: string): Promise<LinkStats> {
    if (!UUID.test(id)) throw new NotFoundException('Link not found');
    const { data: link, error } = await this.c.db.from('share_links').select('*').eq('id', id).eq('deck_id', deckId).maybeSingle();
    if (error) this.c.fail('load the link', error.message);
    if (!link) throw new NotFoundException('Link not found');
    const { data: rows, error: e2 } = await this.c.db.from('share_views').select('*').eq('link_id', id).limit(20000);
    if (e2) this.c.fail('load views', e2.message);
    const views = (rows ?? []) as ViewRow[];
    const deck = await this.decks.get(deckId).catch(() => null);
    const labelOf = new Map((deck?.slides ?? []).map((s) => [s.id, s.label]));
    const order = new Map((deck?.slides ?? []).map((s, i) => [s.id, i]));
    const bySlide = new Map<string, { ms: number; sessions: Set<string> }>();
    const bySession = new Map<string, { at: string; ms: number; slides: number }>();
    for (const v of views) {
      const s = bySlide.get(v.slide_id) ?? { ms: 0, sessions: new Set<string>() };
      s.ms += Number(v.ms);
      s.sessions.add(v.session);
      bySlide.set(v.slide_id, s);
      const q = bySession.get(v.session) ?? { at: v.first_at, ms: 0, slides: 0 };
      q.ms += Number(v.ms);
      q.slides += 1;
      if (v.first_at < q.at) q.at = v.first_at;
      bySession.set(v.session, q);
    }
    return {
      link: toLink(link as LinkRow, views),
      visits: bySession.size,
      totalMs: views.reduce((a, v) => a + Number(v.ms), 0),
      slides: [...bySlide.entries()]
        .map(([slideId, s]) => ({ slideId, label: labelOf.get(slideId) ?? 'Removed slide', ms: s.ms, visits: s.sessions.size }))
        .sort((a, b) => (order.get(a.slideId) ?? 999) - (order.get(b.slideId) ?? 999)),
      recent: [...bySession.entries()]
        .map(([session, q]) => ({ session, ...q }))
        .sort((a, b) => (a.at < b.at ? 1 : -1))
        .slice(0, 30),
    };
  }

  // ----- public: the viewer page -----

  private async liveLink(token: string): Promise<LinkRow> {
    if (!/^[\w-]{10,40}$/.test(token)) throw new NotFoundException('This link does not exist');
    const { data, error } = await this.c.db.from('share_links').select('*').eq('token', token).maybeSingle();
    if (error) this.c.fail('open the link', error.message);
    if (!data || !(data as LinkRow).active) throw new NotFoundException('This link is no longer active');
    return data as LinkRow;
  }

  /** The deck as the client sees it (shown slides, no research, notes or internal fields). */
  @Public()
  @Get('share/:token')
  async open(@Param('token') token: string): Promise<{ deck: Deck; linkId: string }> {
    const link = await this.liveLink(token);
    const deck = clientDeck(normalizeDeck(await this.decks.get(link.deck_id)));
    return { deck, linkId: link.id };
  }

  /** Time on slides, reported by the viewer page every few seconds and when it closes. */
  @Public()
  @Post('share/:token/views')
  async view(@Param('token') token: string, @Body() body: { events?: ViewEvent[] } | ViewEvent[], @Query('t') _t?: string) {
    const link = await this.liveLink(token);
    const events = (Array.isArray(body) ? body : body?.events ?? []).slice(0, 50);
    for (const e of events) {
      if (!e || typeof e.session !== 'string' || !/^[\w-]{8,64}$/.test(e.session)) continue;
      if (typeof e.slideId !== 'string' || !e.slideId || e.slideId.length > 120) continue;
      const ms = Math.round(Number(e.ms));
      // A report covers at most a couple of minutes; anything else is noise.
      if (!Number.isFinite(ms) || ms < 300 || ms > 10 * 60_000) continue;
      const { error } = await this.c.db.rpc('add_share_view', { p_link: link.id, p_session: e.session, p_slide: e.slideId, p_ms: ms });
      if (error) this.c.fail('record the view', error.message);
    }
    return { ok: true as const };
  }
}

// ---------- Stock photos (Unsplash, proxied so the key stays on the server) ----------

export interface StockPhoto {
  id: string;
  thumb: string;
  /** About 1080px wide, for slides. */
  src: string;
  width: number;
  height: number;
  alt: string;
  author: string;
  authorUrl: string;
  /** Unsplash asks apps to call this when a photo is used. */
  download: string;
  color?: string;
}

@Controller('stock')
export class StockController {
  private get key() {
    return process.env.UNSPLASH_ACCESS_KEY?.trim();
  }

  private async call(url: string) {
    if (!this.key) throw new ServiceUnavailableException('Photo search isn’t set up yet. An admin needs to add the Unsplash key (UNSPLASH_ACCESS_KEY) on the server.');
    const res = await fetch(url, { headers: { Authorization: `Client-ID ${this.key}`, 'Accept-Version': 'v1' } });
    if (!res.ok) throw new ServiceUnavailableException(res.status === 403 || res.status === 429 ? 'Photo search has reached its limit for this hour. Try again later, or upload a picture.' : 'Photo search isn’t answering right now. Try again in a moment, or upload a picture.');
    return res.json() as Promise<unknown>;
  }

  @Get('status')
  status() {
    return { unsplash: !!this.key };
  }

  @Get('search')
  async search(@Query('q') q: string, @Query('page') page = '1', @Query('orientation') orientation?: string) {
    const query = String(q ?? '').trim().slice(0, 100);
    if (!query) return { results: [], total: 0 };
    const params = new URLSearchParams({ query, page: String(Math.max(1, Math.min(50, Number(page) || 1))), per_page: '24', content_filter: 'high' });
    if (orientation && ['landscape', 'portrait', 'squarish'].includes(orientation)) params.set('orientation', orientation);
    const data = (await this.call(`https://api.unsplash.com/search/photos?${params}`)) as {
      total: number;
      results: {
        id: string;
        width: number;
        height: number;
        color?: string;
        alt_description?: string;
        description?: string;
        urls: { small: string; regular: string };
        links: { download_location: string };
        user: { name: string; links: { html: string } };
      }[];
    };
    const utm = 'utm_source=copresentation&utm_medium=referral';
    return {
      total: data.total,
      results: data.results.map(
        (r): StockPhoto => ({
          id: r.id,
          thumb: r.urls.small,
          src: r.urls.regular,
          width: r.width,
          height: r.height,
          alt: (r.alt_description || r.description || '').slice(0, 200),
          author: r.user.name,
          authorUrl: `${r.user.links.html}?${utm}`,
          download: r.links.download_location,
          color: r.color,
        }),
      ),
    };
  }

  /** Tell Unsplash a photo was used (their API guidelines). */
  @Post('use')
  async use(@Body() body: { download?: string }) {
    const url = String(body?.download ?? '');
    if (!/^https:\/\/api\.unsplash\.com\/photos\/[\w-]+\/download/.test(url)) throw new BadRequestException('Not an Unsplash download link');
    await this.call(url).catch(() => null);
    return { ok: true as const };
  }
}

@Module({
  imports: [DecksModule],
  controllers: [BrandKitsController, CommentsController, ShareController, StockController],
  providers: [CollabDb, BrandKitsService, ShareService],
  exports: [BrandKitsService, ShareService],
})
export class CollabModule {}
