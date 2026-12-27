import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import sharp from 'sharp';
import type {
  NewReferenceInput,
  PageSection,
  ReferenceItem,
  ReferencePatch,
  SectionBox,
  ServiceLine,
} from '@pm-deck/shared';
import { ASSET_BUCKET, SupabaseService } from '../supabase/supabase.service';
import { AiService } from '../ai/ai.service';
import { ActivityService } from '../activity/activity.module';
import type { ActorRef } from '../common/actor';
import { assertPublicUrl, plainShotError, ScreenshotService, SHOT_FAILED } from './screenshot.service';
import { storeError } from '../common/store-error';
import { OptionsService } from '../options/options.module';

interface Row {
  id: string;
  url: string;
  site_name: string;
  site_type: string;
  section: string;
  service: ServiceLine;
  industry: string;
  added_by: string;
  added_by_id: string | null;
  rating: number | null;
  notes: string;
  shot_status: ReferenceItem['shotStatus'];
  shot_error: string | null;
  screenshot_path: string | null;
  section_path: string | null;
  section_box: SectionBox | null;
  page_size: ReferenceItem['pageSize'] | null;
  sections: PageSection[] | null;
  auto_picked: boolean;
  custom_image: boolean;
  created_at: string;
  updated_at: string;
}

export interface ReferenceFilters {
  q?: string;
  siteType?: string;
  section?: string;
  service?: string;
  industry?: string;
  minRating?: number;
}

const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);

/** Only plain letters, digits, spaces and a few separators reach PostgREST filter strings. */
const safeTerm = (v: string) =>
  v
    .replace(/[^\p{L}\p{N} .&'/-]/gu, ' ')
    .trim()
    .slice(0, 80);

/** Pick a section without AI: match the hint words, otherwise the first big block under the nav. */
export function heuristicPick(sections: PageSection[], hint: string): { index: number; label: string } {
  const words = hint
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 2);
  if (words.length) {
    let best = -1;
    let bestScore = 0;
    sections.forEach((s, i) => {
      const hay = `${s.tag} ${s.heading} ${s.text}`.toLowerCase();
      let score = words.filter((w) => hay.includes(w)).length;
      if (words.includes('hero') && i === firstContent(sections)) score += 2;
      if (words.includes('footer') && s.tag.startsWith('footer')) score += 2;
      if (score > bestScore) [best, bestScore] = [i, score];
    });
    if (best >= 0) return { index: best, label: hint };
  }
  const index = firstContent(sections);
  return {
    index,
    label: hint || (index === 0 || sections[index].box.y < 1000 ? 'Hero' : sections[index].heading || 'Section'),
  };
}

function firstContent(sections: PageSection[]): number {
  const i = sections.findIndex((s) => s.box.height >= 300 && !/^(header|nav|footer)/.test(s.tag));
  return i >= 0 ? i : 0;
}

/** No screenshot takes this long: one still "pending" was cut off by a restart of the API. */
const STUCK_MS = 15 * 60_000;

@Injectable()
export class ReferencesService implements OnApplicationBootstrap {
  private readonly log = new Logger('References');

  constructor(
    private readonly supabase: SupabaseService,
    private readonly shots: ScreenshotService,
    private readonly ai: AiService,
    private readonly activity: ActivityService,
    private readonly options: OptionsService,
  ) {}

  private get db() {
    return this.supabase.db;
  }

  onApplicationBootstrap() {
    if (this.supabase.configured) void this.releaseStuck();
  }

  /** Screenshots run in memory: one that a restart cut off would say "Taking screenshot…" forever. */
  private async releaseStuck() {
    const { error } = await this.db
      .from('reference_items')
      .update({ shot_status: 'failed', shot_error: 'The server restarted while taking this screenshot.' })
      .eq('shot_status', 'pending')
      .lt('updated_at', new Date(Date.now() - STUCK_MS).toISOString());
    if (error) this.log.warn(`Could not check for stuck screenshots: ${error.message}`);
  }

  private toItem = (r: Row): ReferenceItem => ({
    id: r.id,
    url: r.url,
    siteName: r.site_name,
    siteType: r.site_type,
    section: r.section,
    service: r.service,
    industry: r.industry,
    addedBy: r.added_by,
    ...(r.added_by_id ? { addedById: r.added_by_id } : {}),
    rating: r.rating ?? undefined,
    notes: r.notes,
    shotStatus: r.shot_status,
    shotError: r.shot_error ? plainShotError(r.shot_error, r.url) : undefined,
    screenshotUrl: this.supabase.publicUrl(r.screenshot_path),
    sectionUrl: this.supabase.publicUrl(r.section_path),
    sectionBox: r.section_box ?? undefined,
    pageSize: r.page_size ?? undefined,
    sections: r.sections ?? undefined,
    autoPicked: r.auto_picked,
    ...(r.custom_image ? { customImage: true } : {}),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  });

  private fail(what: string, message: string): never {
    throw storeError(what, message);
  }

  async list(f: ReferenceFilters): Promise<ReferenceItem[]> {
    let q = this.db.from('reference_items').select('*').order('created_at', { ascending: false }).limit(500);
    if (f.siteType) q = q.ilike('site_type', safeTerm(f.siteType));
    if (f.section) q = q.ilike('section', `%${safeTerm(f.section)}%`);
    if (f.industry) q = q.ilike('industry', safeTerm(f.industry));
    if (f.service === 'tech' || f.service === 'design') q = q.eq('service', f.service);
    if (f.minRating) q = q.gte('rating', f.minRating);
    const term = f.q ? safeTerm(f.q) : '';
    if (term) {
      const like = `%${term}%`;
      q = q.or(
        ['site_name', 'url', 'site_type', 'section', 'industry', 'notes', 'added_by']
          .map((c) => `${c}.ilike.${like}`)
          .join(','),
      );
    }
    const { data, error } = await q;
    if (error) this.fail('load the references', error.message || error.code || 'unknown error');
    return (data as Row[]).map(this.toItem);
  }

  /** Distinct values for the filter dropdowns and tag suggestions. */
  async facets(): Promise<{ siteTypes: string[]; sections: string[]; industries: string[] }> {
    const { data, error } = await this.db.from('reference_items').select('site_type, section, industry').limit(2000);
    if (error) this.fail('load the filters', error.message || error.code || 'unknown error');
    const uniq = (vals: string[]) =>
      [...new Map(vals.filter(Boolean).map((v) => [v.toLowerCase(), v])).values()].sort((a, b) => a.localeCompare(b));
    const rows = data as Pick<Row, 'site_type' | 'section' | 'industry'>[];
    return {
      siteTypes: uniq(rows.map((r) => r.site_type)),
      sections: uniq(rows.map((r) => r.section)),
      industries: uniq(rows.map((r) => r.industry)),
    };
  }

  async get(id: string): Promise<ReferenceItem> {
    return this.toItem(await this.row(id));
  }

  private async row(id: string): Promise<Row> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BadRequestException('That reference doesn’t exist any more.');
    const { data, error } = await this.db.from('reference_items').select('*').eq('id', id).maybeSingle();
    if (error) this.fail('open the reference', error.message || error.code || 'unknown error');
    if (!data) throw new NotFoundException('That reference doesn’t exist any more.');
    return data as Row;
  }

  async create(input: NewReferenceInput, actor: ActorRef): Promise<ReferenceItem> {
    const url = await assertPublicUrl(text(input?.url, 2000) ?? '');
    const { data, error } = await this.db
      .from('reference_items')
      .insert({
        url: url.toString(),
        site_name: text(input.siteName, 120) || url.hostname.replace(/^www\./, ''),
        site_type: text(input.siteType, 80) ?? '',
        section: text(input.section, 80) ?? '',
        service: input.service === 'design' ? 'design' : 'tech',
        industry: text(input.industry, 80) ?? '',
        rating: this.rating(input.rating),
        notes: text(input.notes, 2000) ?? '',
        added_by: actor.name,
        added_by_id: actor.id,
      })
      .select('*')
      .single();
    if (error) this.fail('add the reference', error.message || error.code || 'unknown error');
    const row = data as Row;
    await this.activity.record(actor, 'reference.added', 'reference', row.id, { siteName: row.site_name });
    void this.options.remember({ industry: row.industry, siteType: row.site_type, section: row.section }, actor);
    void this.process(row.id, !input.siteName);
    return this.toItem(row);
  }

  async update(id: string, patch: ReferencePatch, actor: ActorRef): Promise<ReferenceItem> {
    await this.row(id);
    const next: Partial<Row> = { updated_at: new Date().toISOString() };
    if (patch.siteName !== undefined) next.site_name = text(patch.siteName, 120) ?? '';
    if (patch.siteType !== undefined) next.site_type = text(patch.siteType, 80) ?? '';
    if (patch.section !== undefined) next.section = text(patch.section, 80) ?? '';
    if (patch.industry !== undefined) next.industry = text(patch.industry, 80) ?? '';
    if (patch.notes !== undefined) next.notes = text(patch.notes, 2000) ?? '';
    if (patch.service !== undefined) next.service = patch.service === 'design' ? 'design' : 'tech';
    if (patch.rating !== undefined) next.rating = this.rating(patch.rating);
    const item = await this.save(id, next);
    void this.options.remember({ industry: next.industry, siteType: next.site_type, section: next.section }, actor);
    return item;
  }

  /** Use a different block, or a hand-adjusted box, as the section image. */
  async setSection(id: string, body: { index?: number; box?: SectionBox }): Promise<ReferenceItem> {
    const row = await this.row(id);
    if (!row.screenshot_path || !row.page_size) throw new BadRequestException('The screenshot is not ready yet');
    let box: SectionBox | undefined;
    if (typeof body?.index === 'number') box = row.sections?.[body.index]?.box;
    else if (body?.box) box = body.box;
    const finite = (b: SectionBox | undefined): b is SectionBox =>
      Boolean(b) && [b!.x, b!.y, b!.width, b!.height].every((n) => typeof n === 'number' && Number.isFinite(n));
    if (!finite(box)) throw new BadRequestException('Send a section index or a box with x, y, width and height');
    const full = await this.download(row.screenshot_path);
    const { path, box: clamped } = await this.crop(row.id, full, box, row.page_size);
    const old = row.section_path;
    const item = await this.save(id, {
      section_path: path,
      section_box: clamped,
      auto_picked: false,
      custom_image: false,
    });
    if (old && old !== path) await this.db.storage.from(ASSET_BUCKET).remove([old]);
    return item;
  }

  /** Use an uploaded picture (a `data:image/…;base64,` URL) instead of the screenshot crop. */
  async setImage(id: string, dataUrl: unknown): Promise<ReferenceItem> {
    const row = await this.row(id);
    const m = typeof dataUrl === 'string' ? /^data:image\/(png|jpeg|webp|gif);base64,(.+)$/i.exec(dataUrl) : null;
    if (!m) throw new BadRequestException('Send a PNG, JPEG, WebP or GIF image');
    const input = Buffer.from(m[2], 'base64');
    if (input.length > 20 * 1024 * 1024) throw new BadRequestException('The image is larger than 20 MB');
    let bytes: Buffer;
    try {
      // Same treatment as screenshots: at most 2400px wide; WebP keeps transparency.
      bytes = await sharp(input, { animated: false })
        .rotate()
        .resize({ width: 2400, withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      throw new BadRequestException('That file couldn’t be opened as a picture. Try a PNG or JPEG.');
    }
    const path = await this.supabase.upload(`refs/${id}/custom-${Date.now()}.webp`, bytes, 'image/webp');
    const old = row.section_path;
    const item = await this.save(id, {
      section_path: path,
      custom_image: true,
      auto_picked: false,
      // An upload also rescues a reference whose screenshot failed.
      ...(row.shot_status !== 'ready' ? { shot_status: 'ready' as const, shot_error: null } : {}),
    });
    if (old && old !== path) await this.db.storage.from(ASSET_BUCKET).remove([old]);
    return item;
  }

  /** Drop the uploaded picture: crop the section from the screenshot again (or retake it). */
  async resetImage(id: string): Promise<ReferenceItem> {
    const row = await this.row(id);
    if (!row.custom_image) return this.toItem(row);
    const old = row.section_path;
    if (row.screenshot_path && row.page_size && row.section_box) {
      const full = await this.download(row.screenshot_path);
      const { path, box } = await this.crop(row.id, full, row.section_box, row.page_size);
      const item = await this.save(id, { section_path: path, section_box: box, custom_image: false });
      if (old && old !== path) await this.db.storage.from(ASSET_BUCKET).remove([old]);
      return item;
    }
    const item = await this.save(id, {
      section_path: null,
      custom_image: false,
      shot_status: 'pending',
      shot_error: null,
    });
    if (old) await this.db.storage.from(ASSET_BUCKET).remove([old]);
    void this.process(id, false);
    return item;
  }

  async recapture(id: string): Promise<ReferenceItem> {
    await this.row(id);
    const item = await this.save(id, { shot_status: 'pending', shot_error: null });
    void this.process(id, false);
    return item;
  }

  async remove(id: string): Promise<{ ok: true }> {
    const row = await this.row(id);
    const paths = [row.screenshot_path, row.section_path].filter((p): p is string => Boolean(p));
    const { error } = await this.db.from('reference_items').delete().eq('id', id);
    if (error) this.fail('delete the reference', error.message || error.code || 'unknown error');
    if (paths.length) await this.db.storage.from(ASSET_BUCKET).remove(paths);
    return { ok: true };
  }

  private rating(v: unknown): number | null {
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
  }

  private async save(id: string, patch: Partial<Row>): Promise<ReferenceItem> {
    const { data, error } = await this.db
      .from('reference_items')
      .update({ updated_at: new Date().toISOString(), ...patch })
      .eq('id', id)
      .select('*')
      .single();
    if (error) this.fail('save the reference', error.message || error.code || 'unknown error');
    return this.toItem(data as Row);
  }

  private async download(path: string): Promise<Buffer> {
    const { data, error } = await this.db.storage.from(ASSET_BUCKET).download(path);
    if (error || !data) this.fail('load the screenshot', error?.message ?? 'empty file');
    return Buffer.from(await data.arrayBuffer());
  }

  private async crop(id: string, full: Buffer, box: SectionBox, page: { width: number; height: number }) {
    const left = Math.max(0, Math.min(Math.round(box.x), page.width - 1));
    const top = Math.max(0, Math.min(Math.round(box.y), page.height - 1));
    const clamped: SectionBox = {
      x: left,
      y: top,
      width: Math.max(1, Math.min(Math.round(box.width), page.width - left)),
      height: Math.max(1, Math.min(Math.round(box.height), page.height - top)),
    };
    const img = await sharp(full)
      .extract({ left, top, width: clamped.width, height: clamped.height })
      .jpeg({ quality: 82 })
      .toBuffer();
    // New file name every time, so browsers and the CDN never show a stale crop.
    const path = await this.supabase.upload(`refs/${id}/section-${Date.now()}.jpg`, img, 'image/jpeg');
    return { path, box: clamped };
  }

  /** Screenshot the page, pick the valuable section and crop it. Runs in the background. */
  private async process(id: string, useTitle: boolean): Promise<void> {
    try {
      const row = await this.row(id);
      const cap = await this.shots.capture(row.url);
      const fullPath = await this.supabase.upload(`refs/${id}/full.jpg`, cap.image, 'image/jpeg');

      let pick = heuristicPick(cap.sections, row.section);
      if (this.ai.configured && cap.sections.length > 1) {
        try {
          pick = await this.ai.pickSection({
            url: row.url,
            siteName: row.site_name,
            hint: row.section,
            sections: cap.sections.map((s) => ({
              tag: s.tag,
              heading: s.heading,
              text: s.text,
              y: s.box.y,
              height: s.box.height,
            })),
          });
        } catch (err) {
          this.log.warn(`AI section pick failed for ${row.url}, using the automatic pick: ${(err as Error).message}`);
        }
      }
      const box = cap.sections[pick.index]?.box ?? { x: 0, y: 0, width: cap.pageSize.width, height: 900 };
      // Someone's uploaded picture stays; only the screenshot and section box are refreshed.
      const { path, box: clamped } = row.custom_image
        ? { path: row.section_path, box }
        : await this.crop(id, cap.image, box, cap.pageSize);
      const old = row.section_path;

      await this.save(id, {
        shot_status: 'ready',
        shot_error: null,
        screenshot_path: fullPath,
        section_path: path,
        section_box: clamped,
        page_size: cap.pageSize,
        sections: cap.sections,
        auto_picked: !row.custom_image,
        ...(row.section ? {} : { section: pick.label }),
        ...(useTitle && cap.title ? { site_name: cap.title.split(/\s[|–—-]\s/)[0].slice(0, 120) } : {}),
      });
      if (old && old !== path) await this.db.storage.from(ASSET_BUCKET).remove([old]);
    } catch (err) {
      this.log.warn(`Screenshot failed for ${id}: ${(err as Error).message}`);
      // Our own messages are written for people; anything else (the browser's, sharp's) only goes to the log.
      const message = err instanceof HttpException ? err.message : SHOT_FAILED;
      await this.db
        .from('reference_items')
        .update({ shot_status: 'failed', shot_error: message.slice(0, 500), updated_at: new Date().toISOString() })
        .eq('id', id);
    }
  }
}
