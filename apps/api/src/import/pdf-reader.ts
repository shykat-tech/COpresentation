import { promises as fs } from 'fs';
import { createRequire } from 'module';
import * as path from 'path';
import { UnprocessableEntityException } from '@nestjs/common';
import type { ScreenshotService } from '../references/screenshot.service';
import { typeOf } from '../sites/sites.service';
import { OWN } from './html-reader';
import { installPdf } from './pdf-page';
import { SHOT_SCALE, VIEW, type Progress, type RawItem, type RawPage, type RawPicture } from './raw';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const window: any;

const SHARE_MS = 60_000;
const PDFJS = path.dirname(createRequire(__filename).resolve('pdfjs-dist/package.json'));

/** Mozilla's PDF.js, from the package's own folder. */
async function library(file: string) {
  const m = /^pdfjs\/((?:build|cmaps|standard_fonts|wasm|iccs)\/[\w.-]+)$/.exec(file);
  if (!m) return null;
  return { body: await fs.readFile(path.join(PDFJS, m[1])), type: typeOf(m[1]) };
}

/** Reads a PDF page by page: texts, shapes and pictures as separate parts. Upright pages become a few slides each. */
export async function readPdf(shots: ScreenshotService, bytes: Buffer, max: number, progress: Progress): Promise<RawPage[]> {
  const out: RawPage[] = [];
  let next = 1;
  let total = 0;
  let tries = 0;
  const serve = async (file: string) => {
    if (!file) return { body: Buffer.from('<!doctype html><meta charset="utf-8"><body><script type="module">import * as pdfjs from "/pdfjs/build/pdf.min.mjs"; window.pdfjs = pdfjs;</script>'), type: 'text/html; charset=utf-8' };
    return file === 'file.pdf' ? { body: bytes, type: 'application/pdf' } : library(file);
  };
  while (!total || (next <= total && out.length < max)) {
    await shots.workshop('This PDF', { own: OWN, serve, viewport: VIEW, scale: 1, limit: SHARE_MS + 60_000 }, async (context, attempt) => {
      // The page that broke the browser twice is left out rather than losing the whole file.
      if (attempt && ++tries >= 2) (tries = 0), next++;
      const until = Date.now() + SHARE_MS;
      const page = await context.newPage();
      await page.goto(OWN, { waitUntil: 'load' });
      await page.evaluate(installPdf, { base: OWN, ...VIEW, scale: SHOT_SCALE });
      const file = (await page.evaluate((u) => window.__pdf.open(u), `${OWN}file.pdf`)) as { pages?: number; error?: string };
      if (file.error || !file.pages) {
        throw new UnprocessableEntityException(
          file.error === 'PasswordException' ? 'This PDF is locked with a password. Save a copy without it, then import that.' : 'This PDF couldn’t be opened. It may be damaged: save it again as a PDF and try once more.',
        );
      }
      total = file.pages;
      while (next <= total && out.length < max && Date.now() < until) {
        progress(next - 1, total);
        const { pages } = (await page.evaluate((n) => window.__pdf.read(n), next)) as { pages: { surface: string; back?: string; items: (RawItem & { data?: string })[]; flat?: boolean }[] };
        for (const p of pages) {
          const items = p.items.map((i): RawItem => {
            if (i.kind !== 'picture') return i;
            const { data, ...rest } = i as RawPicture;
            return { ...rest, bytes: Buffer.from(data!, 'base64') };
          });
          out.push({ surface: p.surface, ...(p.back ? { backdrop: Buffer.from(p.back, 'base64') } : {}), items, ...(p.flat ? { flat: true } : {}) });
        }
        next++;
        tries = 0;
        progress(next - 1, total);
      }
    });
  }
  return out.slice(0, max);
}
