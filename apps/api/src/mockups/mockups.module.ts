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
  ServiceUnavailableException,
} from '@nestjs/common';
import { MAX_SCENE_SCREENS, MOCKUP_DEVICES, type MockupDevice, type MockupInput, type MockupItem, type SceneScreen } from '@pm-deck/shared';
import { Actor, type ActorRef } from '../common/actor';
import { SupabaseService } from '../supabase/supabase.service';

interface Row {
  id: string;
  label: string;
  device: string;
  src: string;
  w: number;
  h: number;
  quad: [number, number][];
  screen: number;
  more: SceneScreen[] | null;
  added_by: string;
  added_by_id: string | null;
  created_at: string;
  updated_at: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEVICES = new Set(MOCKUP_DEVICES.map((d) => d.value));
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Four corners as fractions of the photo; a little outside the photo is fine (a screen cut by the edge). */
function cleanQuad(q: unknown): [number, number][] {
  if (!Array.isArray(q) || q.length !== 4 || !q.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => finite(n) && n >= -0.5 && n <= 1.5)))
    throw new BadRequestException('Each screen needs four corners');
  return (q as [number, number][]).map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)] as [number, number]);
}
function cleanRatio(v: unknown): number {
  if (!finite(v) || v < 0.1 || v > 10) throw new BadRequestException('Screen shape is out of range');
  return v;
}

/** Keep only known fields with sane values. */
export function cleanMockup(input: MockupInput): Partial<Row> {
  const out: Partial<Row> = {};
  if (input.label !== undefined) out.label = String(input.label).trim().slice(0, 80);
  if (input.device !== undefined) out.device = DEVICES.has(input.device as MockupDevice) ? input.device : 'other';
  if (input.src !== undefined) {
    // Uploaded through /assets first: only http(s) URLs are stored.
    if (typeof input.src !== 'string' || !/^https?:\/\//i.test(input.src)) throw new BadRequestException('Upload the photo first');
    out.src = input.src.slice(0, 2000);
  }
  for (const k of ['w', 'h'] as const) {
    if (input[k] === undefined) continue;
    const v = input[k];
    if (!finite(v) || v < 16 || v > 20000) throw new BadRequestException('Photo size is missing');
    out[k] = Math.round(v);
  }
  if (input.quad !== undefined) out.quad = cleanQuad(input.quad);
  if (input.screen !== undefined) out.screen = cleanRatio(input.screen);
  if (input.more !== undefined) {
    if (!Array.isArray(input.more) || input.more.length > MAX_SCENE_SCREENS - 1) throw new BadRequestException(`At most ${MAX_SCENE_SCREENS} screens`);
    out.more = input.more.map((m) => ({
      quad: cleanQuad(m?.quad),
      screen: cleanRatio(m?.screen),
      device: (DEVICES.has(m?.device) ? m.device : 'other') as MockupDevice,
    }));
  }
  return out;
}

@Injectable()
export class MockupsService {
  constructor(private readonly supabase: SupabaseService) {}

  private get db() {
    return this.supabase.db;
  }

  private toItem = (r: Row): MockupItem => ({
    id: r.id,
    label: r.label,
    device: (DEVICES.has(r.device as MockupDevice) ? r.device : 'other') as MockupDevice,
    src: r.src,
    w: r.w,
    h: r.h,
    quad: r.quad,
    screen: r.screen,
    ...(r.more?.length ? { more: r.more } : {}),
    addedBy: r.added_by,
    ...(r.added_by_id ? { addedById: r.added_by_id } : {}),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  });

  private fail(what: string, message?: string): never {
    throw new ServiceUnavailableException(`Could not ${what}: ${message || 'unknown error'}`);
  }

  async list(): Promise<MockupItem[]> {
    const { data, error } = await this.db.from('mockups').select('*').order('updated_at', { ascending: false }).limit(500);
    if (error) this.fail('list mockups', error.message);
    return (data as Row[]).map(this.toItem);
  }

  async create(input: MockupInput, actor: ActorRef): Promise<MockupItem> {
    const row = cleanMockup(input ?? {});
    if (!row.src || !row.w || !row.h || !row.quad) throw new BadRequestException('Add a photo and place the screen');
    const { data, error } = await this.db
      .from('mockups')
      .insert({ label: 'Mockup', screen: 1, device: 'other', ...row, added_by: actor.name, added_by_id: actor.id })
      .select('*')
      .single();
    if (error) this.fail('save the mockup', error.message);
    return this.toItem(data as Row);
  }

  async update(id: string, input: MockupInput): Promise<MockupItem> {
    if (!UUID.test(id)) throw new NotFoundException('Mockup not found');
    const row = cleanMockup(input ?? {});
    const { data, error } = await this.db
      .from('mockups')
      .update({ ...row, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) this.fail('save the mockup', error.message);
    if (!data) throw new NotFoundException('Mockup not found');
    return this.toItem(data as Row);
  }

  async remove(id: string) {
    if (!UUID.test(id)) throw new NotFoundException('Mockup not found');
    const { error } = await this.db.from('mockups').delete().eq('id', id);
    if (error) this.fail('delete the mockup', error.message);
    return { ok: true as const };
  }
}

@Controller('mockups')
export class MockupsController {
  constructor(private readonly mockups: MockupsService) {}

  @Get()
  list() {
    return this.mockups.list();
  }

  @Post()
  create(@Body() body: MockupInput, @Actor() actor: ActorRef) {
    return this.mockups.create(body, actor);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: MockupInput) {
    return this.mockups.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.mockups.remove(id);
  }
}

@Module({ controllers: [MockupsController], providers: [MockupsService] })
export class MockupsModule {}
