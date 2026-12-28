import { BadRequestException, Body, Controller, Injectable, Module, Post } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { SupabaseService } from '../supabase/supabase.service';

const TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  // Short clips for video elements (the JSON body limit keeps them under ~18 MB).
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};
const MAX_BYTES = 20 * 1024 * 1024;
const FOLDERS = new Set(['uploads', 'decks']);

@Injectable()
export class AssetsService {
  constructor(private readonly supabase: SupabaseService) {}

  /** Pictures are kept as files (without Supabase they stay inside the deck). */
  get stores() {
    return this.supabase.configured;
  }

  /** Upload a `data:image/...;base64,` (or short `data:video/...`) URL; returns its public URL. */
  async uploadDataUrl(dataUrl: string, folder = 'uploads'): Promise<string> {
    const m = /^data:([a-z0-9.+/-]+);base64,(.+)$/i.exec(dataUrl ?? '');
    if (!m) throw new BadRequestException('That file couldn’t be read. Try another one.');
    const type = m[1].toLowerCase();
    const ext = TYPES[type];
    if (!ext) throw new BadRequestException('That kind of file can’t be used here. Try a PNG, JPEG, WebP, SVG or GIF.');
    const bytes = Buffer.from(m[2], 'base64');
    if (bytes.length > MAX_BYTES) throw new BadRequestException('Image is larger than 20 MB');
    const safeFolder = FOLDERS.has(folder) ? folder : 'uploads';
    return this.uploadBytes(bytes, type, safeFolder);
  }

  /** A picture made here (deck import): its public URL, or the picture itself as a data URL without Storage. */
  async uploadBytes(bytes: Buffer, type: string, folder = 'decks'): Promise<string> {
    if (!this.supabase.configured) return `data:${type};base64,${bytes.toString('base64')}`;
    const path = await this.supabase.upload(`${folder}/${randomUUID()}.${TYPES[type]}`, bytes, type);
    return this.supabase.publicUrl(path)!;
  }
}

@Controller('assets')
export class AssetsController {
  constructor(private readonly assets: AssetsService) {}

  @Post()
  async upload(@Body() body: { dataUrl?: string; folder?: string }) {
    if (typeof body?.dataUrl !== 'string') throw new BadRequestException('That file couldn’t be read. Try another one.');
    return { url: await this.assets.uploadDataUrl(body.dataUrl, body.folder) };
  }
}

@Module({ controllers: [AssetsController], providers: [AssetsService], exports: [AssetsService] })
export class AssetsModule {}
