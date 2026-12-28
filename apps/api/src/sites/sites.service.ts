import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { unzipSync } from 'fflate';
import type { UploadedSite } from '@pm-deck/shared';
import { ASSET_BUCKET, SupabaseService } from '../supabase/supabase.service';
import { storeError } from '../common/store-error';

/** Largest upload (the zip or the .html), bytes. nginx allows 30 MB a request. */
export const MAX_UPLOAD = 28 * 1024 * 1024;
/** Unzipped, all files together (stops zip bombs before anything is inflated). */
const MAX_TOTAL = 120 * 1024 * 1024;
const MAX_FILES = 3000;
/** Served files kept in memory (the server is short of memory: keep this small). */
const CACHE_BYTES = 32 * 1024 * 1024;

/** Files of uploads without Supabase: data/sites/<id>/… */
const SITES_DIR = path.resolve(process.cwd(), 'data', 'sites');
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  map: 'application/json; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  wasm: 'application/wasm',
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  pdf: 'application/pdf',
};
export const typeOf = (file: string) => TYPES[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream';

/**
 * A path inside an upload, made safe: forward slashes, no "..", no leading slash, no hidden or macOS files.
 * null = leave the file out.
 */
export function cleanPath(raw: string): string | null {
  const p = path.posix.normalize(raw.replace(/\\/g, '/')).replace(/^\/+/, '');
  if (!p || p === '.' || p.startsWith('..') || p.includes('\0') || p.endsWith('/')) return null;
  const parts = p.split('/');
  if (parts.some((s) => s === '..' || s === '__MACOSX' || s.startsWith('.'))) return null;
  return p;
}

/** The zip's files by clean path; a single folder at the top (my-site/…) is taken off. */
export function unzipFiles(bytes: Buffer): Map<string, Uint8Array> {
  let count = 0;
  let total = 0;
  let out: Record<string, Uint8Array>;
  try {
    out = unzipSync(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length), {
      filter: (f) => {
        if (!cleanPath(f.name)) return false;
        count++;
        total += f.originalSize;
        if (count > MAX_FILES) throw new BadRequestException(`The zip has more than ${MAX_FILES} files`);
        if (total > MAX_TOTAL) throw new BadRequestException('The zip is larger than 120 MB unpacked');
        return true;
      },
    });
  } catch (err) {
    if (err instanceof BadRequestException) throw err;
    throw new BadRequestException('That zip couldn’t be opened. It may be damaged: zip the files again and try once more.');
  }
  const files = new Map<string, Uint8Array>();
  for (const [raw, data] of Object.entries(out)) {
    const p = cleanPath(raw);
    if (p) files.set(p, data);
  }
  if (!files.size) throw new BadRequestException('The zip is empty');
  const tops = new Set([...files.keys()].map((f) => (f.includes('/') ? f.split('/')[0] : '')));
  if (tops.size === 1 && !tops.has('')) {
    const top = [...tops][0] + '/';
    return new Map([...files.entries()].map(([f, d]) => [f.slice(top.length), d]));
  }
  return files;
}

/**
 * HTML designs uploaded for a deck (a zip of a static site, or one .html file). Files go to Storage under
 * `sites/<id>/` (or data/sites without Supabase) and are served back by `GET /api/sites/<id>/<path>` with a
 * sandbox policy, so a design's scripts never run with the app's origin.
 */
@Injectable()
export class SitesService {
  private readonly log = new Logger('Sites');
  private readonly cache = new Map<string, { body: Buffer; type: string }>();
  private cached = 0;

  constructor(private readonly supabase: SupabaseService) {}

  async upload(bytes: Buffer, fileName: string): Promise<UploadedSite & { files: number; bytes: number }> {
    if (!bytes?.length) throw new BadRequestException('The file is empty');
    if (bytes.length > MAX_UPLOAD) throw new BadRequestException('The file is larger than 28 MB');
    const name = fileName.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 120) || 'design.zip';
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;

    let files: Map<string, Uint8Array>;
    if (isZip) files = unzipFiles(bytes);
    else if (/\.html?$/i.test(name) || /^\s*(<!doctype|<html|<head|<body|<)/i.test(bytes.subarray(0, 200).toString('utf8'))) {
      files = new Map([['index.html', bytes]]);
    } else {
      throw new BadRequestException('Upload a .zip of the design (with an index.html) or a single .html file');
    }

    const entry = files.has('index.html')
      ? 'index.html'
      : [...files.keys()]
          .filter((f) => /\.html?$/i.test(f))
          .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b))[0];
    if (!entry) throw new BadRequestException('There is no HTML page in the zip');

    const { id, bytes: total } = await this.store(files);
    this.log.log(`Uploaded design ${id}: ${files.size} files, ${(total / 1024 / 1024).toFixed(1)} MB`);
    return { id, entry, name, files: files.size, bytes: total };
  }

  /** Files of a design, kept under an id of their own. */
  async store(files: Map<string, Uint8Array>): Promise<{ id: string; bytes: number }> {
    const id = randomUUID();
    let total = 0;
    const list = [...files.entries()];
    // A few at a time: fast enough for a few hundred files, gentle on Storage.
    for (let i = 0; i < list.length; i += 8) {
      await Promise.all(
        list.slice(i, i + 8).map(([file, data]) => {
          total += data.length;
          return this.put(id, file, Buffer.from(data));
        }),
      );
    }
    return { id, bytes: total };
  }

  private async put(id: string, file: string, body: Buffer) {
    if (this.supabase.configured) {
      const { error } = await this.supabase.db.storage
        .from(ASSET_BUCKET)
        .upload(`sites/${id}/${file}`, body, { contentType: typeOf(file), upsert: true, cacheControl: '3600' });
      if (error) throw storeError('save the design', error.message);
      return;
    }
    const dest = path.join(SITES_DIR, id, ...file.split('/'));
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, body);
  }

  /** One file of an upload; a folder ("" or ending in "/") = its index.html. */
  async get(id: string, rawPath: string): Promise<{ body: Buffer; type: string }> {
    if (!ID.test(id)) throw new NotFoundException();
    const want = !rawPath || rawPath.endsWith('/') ? `${rawPath}index.html` : rawPath;
    const file = cleanPath(want);
    if (!file) throw new NotFoundException();
    const key = `${id}/${file}`;
    const hit = this.cache.get(key);
    if (hit) {
      // Most recently used last.
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit;
    }
    let body: Buffer | null = null;
    if (this.supabase.configured) {
      const { data } = await this.supabase.db.storage.from(ASSET_BUCKET).download(`sites/${key}`);
      if (data) body = Buffer.from(await data.arrayBuffer());
    } else {
      body = await fs.readFile(path.join(SITES_DIR, id, ...file.split('/'))).catch(() => null);
    }
    if (!body) throw new NotFoundException();
    const out = { body, type: typeOf(file) };
    if (body.length < CACHE_BYTES / 8) {
      this.cache.set(key, out);
      this.cached += body.length;
      for (const [k, v] of this.cache) {
        if (this.cached <= CACHE_BYTES) break;
        this.cache.delete(k);
        this.cached -= v.body.length;
      }
    }
    return out;
  }
}
