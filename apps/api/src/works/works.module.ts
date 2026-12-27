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
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  GALLERY_SLOTS,
  WORK_COVER_LAYOUTS,
  type GalleryLayout,
  type WorkCoverLayout,
  type WorkGallery,
  type WorkInput,
  type WorkItem,
} from '@pm-deck/shared';
import { Actor, type ActorRef } from '../common/actor';
import { SupabaseService } from '../supabase/supabase.service';
import { storeError } from '../common/store-error';
import { OptionsService } from '../options/options.module';

interface Row {
  id: string;
  name: string;
  client: string;
  services: string[];
  industry: string;
  year: string;
  url: string;
  color: string;
  cover: string;
  cover_layout: string;
  galleries: WorkGallery[];
  added_by: string;
  added_by_id: string | null;
  created_at: string;
  updated_at: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
/** Images are uploaded through /assets first; only http(s) URLs are stored. */
const imageUrl = (v: unknown) => {
  const s = str(v, 2000);
  return s && /^https?:\/\//i.test(s) ? s : '';
};

/** Keep only known fields with sane values. */
export function cleanWork(input: WorkInput): Partial<Row> {
  const out: Partial<Row> = {};
  const name = str(input.name, 120);
  if (name !== undefined) out.name = name;
  const client = str(input.client, 120);
  if (client !== undefined) out.client = client;
  if (Array.isArray(input.services)) {
    out.services = input.services
      .map((s) => str(s, 80) ?? '')
      .filter(Boolean)
      .slice(0, 8);
  }
  for (const key of ['industry', 'year', 'url'] as const) {
    const v = str(input[key], key === 'url' ? 500 : 80);
    if (v !== undefined) out[key] = v;
  }
  if (input.color !== undefined) {
    if (!/^#[0-9a-f]{6}$/i.test(String(input.color))) throw new BadRequestException('Color must look like #be1e2d');
    out.color = String(input.color).toLowerCase();
  }
  if (input.cover !== undefined) out.cover = imageUrl(input.cover);
  if (input.coverLayout !== undefined) {
    out.cover_layout = (WORK_COVER_LAYOUTS as readonly string[]).includes(input.coverLayout)
      ? (input.coverLayout as WorkCoverLayout)
      : 'split';
  }
  if (input.galleries !== undefined) {
    if (!Array.isArray(input.galleries)) throw new BadRequestException('galleries must be a list');
    out.galleries = input.galleries.slice(0, 12).map((g) => ({
      id: typeof g?.id === 'string' && /^[\w-]{1,40}$/.test(g.id) ? g.id : randomUUID().slice(0, 8),
      layout: (g?.layout in GALLERY_SLOTS ? g.layout : 'feature-left') as GalleryLayout,
      images: (Array.isArray(g?.images) ? g.images : []).slice(0, 6).map(imageUrl),
    }));
  }
  return out;
}

@Injectable()
export class WorksService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly options: OptionsService,
  ) {}

  private get db() {
    return this.supabase.db;
  }

  private toItem = (r: Row): WorkItem => ({
    id: r.id,
    name: r.name,
    client: r.client,
    services: r.services ?? [],
    industry: r.industry,
    year: r.year,
    url: r.url,
    color: r.color,
    cover: r.cover,
    coverLayout: (WORK_COVER_LAYOUTS as readonly string[]).includes(r.cover_layout)
      ? (r.cover_layout as WorkCoverLayout)
      : 'split',
    galleries: r.galleries ?? [],
    addedBy: r.added_by,
    ...(r.added_by_id ? { addedById: r.added_by_id } : {}),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  });

  private fail(what: string, message?: string): never {
    throw storeError(what, message);
  }

  async list(): Promise<WorkItem[]> {
    const { data, error } = await this.db
      .from('works')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(500);
    if (error) this.fail('load the works', error.message);
    return (data as Row[]).map(this.toItem);
  }

  async get(id: string): Promise<WorkItem> {
    if (!UUID.test(id)) throw new NotFoundException('Work not found');
    const { data, error } = await this.db.from('works').select('*').eq('id', id).maybeSingle();
    if (error) this.fail('load the work', error.message);
    if (!data) throw new NotFoundException('Work not found');
    return this.toItem(data as Row);
  }

  async create(input: WorkInput, actor: ActorRef): Promise<WorkItem> {
    const row = cleanWork(input ?? {});
    if (!row.name) throw new BadRequestException('Give the work a name');
    const { data, error } = await this.db
      .from('works')
      .insert({ ...row, added_by: actor.name, added_by_id: actor.id })
      .select('*')
      .single();
    if (error) this.fail('save the work', error.message);
    void this.options.remember({ industry: row.industry, service: row.services }, actor);
    return this.toItem(data as Row);
  }

  async update(id: string, input: WorkInput, actor: ActorRef): Promise<WorkItem> {
    if (!UUID.test(id)) throw new NotFoundException('Work not found');
    const row = cleanWork(input ?? {});
    if (row.name === '') throw new BadRequestException('Give the work a name');
    const { data, error } = await this.db
      .from('works')
      .update({ ...row, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) this.fail('save the work', error.message);
    if (!data) throw new NotFoundException('Work not found');
    void this.options.remember({ industry: row.industry, service: row.services }, actor);
    return this.toItem(data as Row);
  }

  async remove(id: string) {
    if (!UUID.test(id)) throw new NotFoundException('Work not found');
    const { error } = await this.db.from('works').delete().eq('id', id);
    if (error) this.fail('delete the work', error.message);
    return { ok: true as const };
  }
}

@Controller('works')
export class WorksController {
  constructor(private readonly works: WorksService) {}

  @Get()
  list() {
    return this.works.list();
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.works.get(id);
  }

  @Post()
  create(@Body() body: WorkInput, @Actor() actor: ActorRef) {
    return this.works.create(body, actor);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: WorkInput, @Actor() actor: ActorRef) {
    return this.works.update(id, body, actor);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.works.remove(id);
  }
}

@Module({ controllers: [WorksController], providers: [WorksService], exports: [WorksService] })
export class WorksModule {}
