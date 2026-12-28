import { Logger } from '@nestjs/common';
import type { LiveShow } from '@pm-deck/shared';
import type { BrowserContext, Frame, Page } from 'playwright';
import sharp from 'sharp';
import { probeParts } from './live-page';
import { difference } from './pictures';
import { VIEW, type RawBox } from './raw';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const window: any;

const log = new Logger('Import');

/** The page that holds the frame (answered by the reader, see `readHtml`). */
export const BENCH = '__bench.html';
export const BENCH_HTML = '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden;background:none}iframe{display:block;border:0}</style><body>';

export interface FoundPart {
  targets: string[];
  name: string;
  /** Only a canvas, video or frame: its picture may differ from one moment to the next. */
  media: boolean;
}

/** How alike the outlines of two pictures are, 1 = the same (their colors don't matter). */
async function alike(a: Buffer, b: Buffer): Promise<number> {
  const edges = (i: Buffer) =>
    sharp(i).removeAlpha().greyscale().resize({ width: 320, height: 180, fit: 'fill' }).convolve({ width: 3, height: 3, kernel: [-1, -1, -1, -1, 8, -1, -1, -1, -1], scale: 1, offset: 0 }).blur(1.5).raw().toBuffer();
  const [x, y] = await Promise.all([edges(a), edges(b)]);
  let [xy, xx, yy] = [0, 0, 0];
  for (let i = 0; i < x.length; i++) {
    xy += x[i] * y[i];
    xx += x[i] * x[i];
    yy += y[i] * y[i];
  }
  return xx && yy ? xy / Math.sqrt(xx * yy) : xx === yy ? 1 : 0;
}

/**
 * Tries the working parts of a slide where they will live: the file in a sandboxed frame, brought to that slide. One
 * bench serves all slides of a file.
 */
export class Bench {
  private page: Page | null = null;
  private frame: Frame | null = null;

  constructor(
    private readonly context: BrowserContext,
    private readonly own: string,
    private readonly entry: string,
  ) {}

  /** The file at this slide, everything shown (`targets` empty) or only a part. null = it doesn't come up. */
  private async load(show: LiveShow, dark: boolean): Promise<Frame | null> {
    this.page ??= await this.context.newPage();
    if (!this.page.url().endsWith(BENCH)) await this.page.goto(this.own + BENCH);
    const handle = await this.page.evaluateHandle(
      ({ src, name, w, h, dark }) => {
        document.querySelector('iframe')?.remove();
        const f = document.createElement('iframe');
        f.setAttribute('sandbox', 'allow-scripts');
        f.name = name;
        f.style.width = `${w}px`;
        f.style.height = `${h}px`;
        f.style.colorScheme = dark ? 'dark' : 'normal';
        f.src = src;
        document.body.append(f);
        return f;
      },
      { src: this.own + this.entry.split('/').map(encodeURIComponent).join('/'), name: JSON.stringify({ coLive: show }), w: VIEW.width, h: VIEW.height, dark },
    );
    this.frame = await handle.asElement()!.contentFrame();
    if (!this.frame) return null;
    const until = Date.now() + 15_000;
    while (Date.now() < until) {
      // The frame may still be on its way from the empty page to the file.
      if (await this.frame.evaluate(() => !!window.__coPart?.ready).catch(() => false)) return this.frame;
      await new Promise((r) => setTimeout(r, 120));
    }
    return null;
  }

  async find(show: Omit<LiveShow, 'targets'>, range?: { top: number; bottom: number }): Promise<FoundPart[] | null> {
    const frame = await this.load({ ...show, targets: [] }, false);
    if (!frame) return null;
    return (await frame.evaluate(probeParts, range)).filter((p) => p.targets.length);
  }

  /** Does each part, alone in its frame, look like it did in the original? */
  async check(show: Omit<LiveShow, 'targets'>, parts: (FoundPart & { box: RawBox; bytes: Buffer })[], dark: boolean): Promise<boolean[]> {
    if (!parts.length) return [];
    const frame = await this.load({ ...show, targets: parts[0].targets }, dark);
    const out: boolean[] = [];
    for (const [i, p] of parts.entries()) {
      if (!frame) {
        out.push(false);
        continue;
      }
      if (i) await frame.evaluate((t) => window.__coPart.only(t), p.targets);
      const clip = { x: p.box.x, y: p.box.y, width: p.box.w, height: p.box.h };
      const shot = await this.page!.screenshot({ clip, type: 'png', omitBackground: true, animations: 'allow', timeout: 20_000 });
      const ink = async (b: Buffer) => ((c) => (c.length < 4 ? 255 : c[3].mean))((await sharp(b).stats()).channels);
      const ground = (b: Buffer) => sharp(b).flatten({ background: '#808080' }).png().toBuffer();
      const [was, now] = [await ink(p.bytes), await ink(shot)];
      // Of what is there to see (most of a part may be empty), how much looks different?
      const [a, b] = [await ground(p.bytes), await ground(shot)];
      const seen = await difference(a, await sharp(a).composite([{ input: Buffer.from([128, 128, 128, 255]), raw: { width: 1, height: 1, channels: 4 }, tile: true }]).png().toBuffer());
      const off = (await difference(a, b)) / Math.max(0.02, seen);
      // A demo that plays by itself may be in other colors by now: then its outlines tell.
      const ok = now > was * 0.5 - 1 && now < was * 1.5 + 12 && (p.media || off <= 0.5 || (await alike(a, b)) > 0.5);
      log.debug(`slide ${show.at + 1} part ${i + 1}: ${Math.round(off * 100)}% different`);
      if (!ok) log.debug(`part “${p.name}” (slide ${show.at + 1}, ${p.targets.join(' ')}) stays a picture (${Math.round(off * 100)}% off, ink ${was.toFixed(0)} → ${now.toFixed(0)})`);
      out.push(ok);
    }
    return out;
  }

  /** The file must not go on running beside the next slide's pictures. */
  async rest() {
    await this.page?.evaluate(() => document.querySelector('iframe')?.remove()).catch(() => undefined);
  }
}
