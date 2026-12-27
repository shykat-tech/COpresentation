import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { LOGO_SCOPES, deckLogoIds, refreshLogoLinks, type Deck, type LogoInput, type LogoItem, type LogoScope } from '@pm-deck/shared';
import { Actor, type ActorRef } from '../common/actor';
import { SupabaseService } from '../supabase/supabase.service';
import { storeError } from '../common/store-error';
import { OptionsService } from '../options/options.module';

interface Row {
  id: string;
  name: string;
  on_light: string;
  on_dark: string;
  industry: string;
  scope: string;
  tags: string[];
  url: string;
  added_by: string;
  added_by_id: string | null;
  created_at: string;
  updated_at: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
/** Pictures are uploaded through /assets first; only http(s) URLs are stored. */
const imageUrl = (v: unknown) => {
  const s = str(v, 2000);
  return s && /^https?:\/\//i.test(s) ? s : '';
};

/** Keep only known fields with sane values. */
export function cleanLogo(input: LogoInput): Partial<Row> {
  const out: Partial<Row> = {};
  const name = str(input.name, 120);
  if (name !== undefined) out.name = name;
  if (input.onLight !== undefined) out.on_light = imageUrl(input.onLight);
  if (input.onDark !== undefined) out.on_dark = imageUrl(input.onDark);
  const industry = str(input.industry, 80);
  if (industry !== undefined) out.industry = industry;
  if (input.scope !== undefined) out.scope = (LOGO_SCOPES as readonly string[]).includes(input.scope) ? input.scope : 'local';
  if (input.tags !== undefined) {
    if (!Array.isArray(input.tags)) throw new BadRequestException('tags must be a list');
    out.tags = [...new Set(input.tags.map((t) => str(t, 40) ?? '').filter(Boolean))].slice(0, 12);
  }
  const url = str(input.url, 500);
  if (url !== undefined) out.url = url;
  return out;
}

@Injectable()
export class LogosService {
  private readonly log = new Logger('Logos');
  constructor(
    private readonly supabase: SupabaseService,
    private readonly options: OptionsService,
  ) {}

  private get db() {
    return this.supabase.db;
  }

  private toItem = (r: Row): LogoItem => ({
    id: r.id,
    name: r.name,
    onLight: r.on_light,
    onDark: r.on_dark,
    industry: r.industry,
    scope: ((LOGO_SCOPES as readonly string[]).includes(r.scope) ? r.scope : 'local') as LogoScope,
    tags: r.tags ?? [],
    url: r.url,
    addedBy: r.added_by,
    ...(r.added_by_id ? { addedById: r.added_by_id } : {}),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  });

  private fail(what: string, message?: string): never {
    throw storeError(what, message);
  }

  async list(): Promise<LogoItem[]> {
    const { data, error } = await this.db.from('logos').select('*').order('name').limit(2000);
    if (error) this.fail('load the logos', error.message);
    return (data as Row[]).map(this.toItem);
  }

  async create(input: LogoInput, actor: ActorRef): Promise<LogoItem> {
    const row = cleanLogo(input ?? {});
    if (!row.name) throw new BadRequestException('Give the logo a client name');
    if (!row.on_light && !row.on_dark) throw new BadRequestException('Add the logo picture');
    const { data, error } = await this.db
      .from('logos')
      .insert({ ...row, added_by: actor.name, added_by_id: actor.id })
      .select('*')
      .single();
    if (error) this.fail('save the logo', error.message);
    void this.options.remember({ industry: row.industry }, actor);
    return this.toItem(data as Row);
  }

  async update(id: string, input: LogoInput, actor: ActorRef): Promise<LogoItem> {
    if (!UUID.test(id)) throw new NotFoundException('Logo not found');
    const row = cleanLogo(input ?? {});
    if (row.name === '') throw new BadRequestException('Give the logo a client name');
    const { data, error } = await this.db
      .from('logos')
      .update({ ...row, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) this.fail('save the logo', error.message);
    if (!data) throw new NotFoundException('Logo not found');
    void this.options.remember({ industry: row.industry }, actor);
    return this.toItem(data as Row);
  }

  async remove(id: string) {
    if (!UUID.test(id)) throw new NotFoundException('Logo not found');
    const { error } = await this.db.from('logos').delete().eq('id', id);
    if (error) this.fail('delete the logo', error.message);
    return { ok: true as const };
  }

  /**
   * Bring the deck's linked logos up to date with the library (in place). Never fails the deck: without Supabase,
   * or when the library can't be read, the deck keeps the copies it has.
   */
  async refresh(deck: Deck): Promise<Deck> {
    if (!this.supabase.configured) return deck;
    const ids = deckLogoIds(deck).filter((id) => UUID.test(id));
    if (!ids.length) return deck;
    try {
      const { data, error } = await this.db.from('logos').select('*').in('id', ids);
      if (error) throw new Error(error.message);
      refreshLogoLinks(deck, (data as Row[]).map(this.toItem));
    } catch (err) {
      this.log.warn(`Could not refresh the logos of ${deck.id}: ${(err as Error).message}`);
    }
    return deck;
  }
}

@Controller('logos')
export class LogosController {
  constructor(private readonly logos: LogosService) {}

  @Get()
  list() {
    return this.logos.list();
  }

  @Post()
  create(@Body() body: LogoInput, @Actor() actor: ActorRef) {
    return this.logos.create(body, actor);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: LogoInput, @Actor() actor: ActorRef) {
    return this.logos.update(id, body, actor);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.logos.remove(id);
  }
}

@Module({ controllers: [LogosController], providers: [LogosService], exports: [LogosService] })
export class LogosModule {}
