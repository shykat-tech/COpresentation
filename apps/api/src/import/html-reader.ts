import { createHash } from 'crypto';
import type { BrowserContext, Page } from 'playwright';
import { Logger, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import type { ScreenshotService } from '../references/screenshot.service';
import type { LiveShow } from '@pm-deck/shared';
import { installReader } from './html-page';
import { recordParts, withRuntime } from './live-page';
import { BENCH, BENCH_HTML, Bench, type FoundPart } from './live-reader';
import { difference, flatColor, meanColor, pack, stack } from './pictures';
import { SHOT_SCALE, VIEW, type Progress, type RawItem, type RawLive, type RawPage, type RawPicture } from './raw';

type Serve = (file: string) => Promise<{ body: Buffer; type: string } | null>;
type Mode = 'toggle' | 'scroll' | 'keys' | 'long';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const window: any;

export const OWN = 'https://import.preview/';
export const MAX_PAGES = 80;
/** The browser is handed back after this long, so a screenshot someone else waits for gets its turn. */
const SHARE_MS = 60_000;
/** More separate pictures than this on one slide: they become its background. */
const MAX_PICTURES = 32;

const log = new Logger('Import');
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Reads an HTML file (or a small site) page by page. `entry` is served by `serve` under a private address. */
export async function readHtml(shots: ScreenshotService, name: string, entry: string, serve: Serve, progress: Progress): Promise<{ pages: RawPage[]; deck: boolean }> {
  const pages: RawPage[] = [];
  /** The file as it will be stored for its working parts: with the script that shows one of them. */
  const file: Serve = async (f) => {
    if (f === BENCH) return { body: Buffer.from(BENCH_HTML), type: 'text/html; charset=utf-8' };
    const hit = await serve(f);
    return hit && /^text\/html/.test(hit.type) ? { ...hit, body: Buffer.from(withRuntime(hit.body.toString('utf8'))) } : hit;
  };
  let total = 0;
  let deck = false;
  let finished = false;
  /** Pages where the browser gave up: read again in the simplest way (one picture and its texts). */
  const heavy = new Set<number>();
  while (!finished) {
    await shots.workshop(
      name,
      { own: OWN, serve: file, viewport: VIEW, scale: SHOT_SCALE, limit: SHARE_MS + 75_000 },
      async (context, attempt) => {
        if (attempt) heavy.add(pages.length);
        const until = Date.now() + SHARE_MS;
        await context.addInitScript(recordParts);
        const bench = new Bench(context, OWN, entry);
        const { page, mode, count, cuts } = await open(context, entry, total);
        total = Math.min(MAX_PAGES, count || MAX_PAGES);
        deck = mode !== 'long';
        let last = '';
        // Decks moved by keys alone start again from the first slide each time.
        const seen = new Set<number>();
        for (let i = mode === 'keys' ? 0 : pages.length; i < total; i++) {
          let hidden = false;
          if (mode === 'keys') {
            if (i > 0 && !(await next(page, last))) break;
            last = await page.evaluate(() => window.__co.signature());
            if (i < pages.length) continue;
          } else if (cuts) await page.evaluate((i) => window.__co.go(i), -1);
          else hidden = !(await show(page, mode, i, seen));
          progress(i, count || i + 1);
          const read = await readPage(context, page, cuts?.[i], heavy.has(i), mode === 'keys' && count !== 1 ? null : { bench, entry });
          // Slides the deck itself leaves out come along switched off.
          pages.push(hidden ? { ...read, hidden } : read);
          progress(i + 1, count || i + 1);
          if (Date.now() > until && i + 1 < total) return;
        }
        finished = true;
      },
    );
  }
  if (!pages.length) throw new UnprocessableEntityException(`We found nothing to import in ${name}. The page came out empty.`);
  return { pages, deck: deck && pages.length > 2 };
}

async function open(context: BrowserContext, entry: string, known: number) {
  const page = await context.newPage();
  page.on('dialog', (d) => void d.dismiss().catch(() => undefined));
  // Links and scripts that lead away must not replace the file being read.
  context.on('page', (p) => p !== page && p.url() !== 'about:blank' && !p.url().startsWith(OWN) && void p.close().catch(() => undefined));
  await page.goto(OWN + entry.split('/').map(encodeURIComponent).join('/'), { waitUntil: 'load', timeout: 30_000 }).catch((err: Error) => {
    if (err.name !== 'TimeoutError') throw err;
  });
  await page.waitForLoadState('networkidle', { timeout: known ? 4000 : 8000 }).catch(() => undefined);
  await page.evaluate(() => (document as any).fonts?.ready.then(() => undefined)).catch(() => undefined);
  await pause(900);
  await page.evaluate(installReader, VIEW);
  const { mode, count } = (await page.evaluate(() => window.__co.detect())) as { mode: Mode; count: number };
  let cuts: { top: number; bottom: number }[] | undefined;
  if (mode === 'keys') {
    // One screen, no slides to be found: it is a deck when an arrow key changes it, else a single page.
    const was = await page.evaluate(() => window.__co.signature());
    await page.keyboard.press('ArrowRight');
    await pause(700);
    const now = await page.evaluate(() => window.__co.signature());
    if (was === now) return { page, mode, count: 1, cuts: undefined };
    await page.reload({ waitUntil: 'load' });
    await pause(900);
    await page.evaluate(installReader, VIEW);
    await page.evaluate(() => window.__co.detect());
    return { page, mode, count: 0, cuts: undefined };
  }
  if (mode === 'long' || mode === 'scroll') await scrollThrough(page);
  if (mode === 'long') {
    await page.evaluate(() => window.__co.settle());
    cuts = await page.evaluate(() => window.__co.cuts());
  }
  return { page, mode, count: cuts ? cuts.length : count, cuts };
}

/** Once down the page and back: pictures load and parts that wait to be seen appear. */
const scrollThrough = (page: Page) =>
  page.evaluate(async () => {
    const all = [document.scrollingElement!, ...Array.from(document.querySelectorAll('body, body *')).filter((e) => e.scrollHeight > e.clientHeight * 1.5 && /auto|scroll/.test(getComputedStyle(e).overflowY))].slice(0, 4);
    for (const el of all) {
      for (let y = 0; y < Math.min(el.scrollHeight, 50_000); y += innerHeight * 0.8) {
        el.scrollTo({ top: y, behavior: 'instant' });
        await new Promise((r) => setTimeout(r, 90));
      }
      el.scrollTo({ top: 0, behavior: 'instant' });
    }
  });

/** The next state of a deck that only listens to keys; false = it has ended. */
async function next(page: Page, was: string): Promise<boolean> {
  for (const key of ['ArrowRight', 'ArrowRight', 'Space', 'ArrowDown']) {
    await page.keyboard.press(key);
    await pause(550);
    const now = await page.evaluate(() => window.__co.signature());
    if (now !== was) return true;
  }
  return false;
}

/**
 * Bring slide `i` up the way a presenter would (its scripts run, numbers count up), or by hand when that fails.
 * false = the deck passes over it (`seen` = the slides it did show).
 */
async function show(page: Page, mode: Mode, i: number, seen: Set<number>): Promise<boolean> {
  await page.evaluate((i) => (window.__co.cameraOff(), window.__co.go(i)), i);
  if (mode === 'scroll') return true;
  const now = () => page.evaluate(() => window.__co.current() as number);
  let at = await now();
  if (at >= 0) seen.add(at);
  // Slides built up step by step need several presses; a deck that doesn't move at all isn't driven by keys.
  for (let still = 0; still < (seen.size > 1 ? 14 : 4) && at < i && !seen.has(i); ) {
    await page.keyboard.press('ArrowRight');
    await pause(still ? 150 : 300);
    const next = await now();
    if (next < 0) break;
    still = next === at ? still + 1 : 0;
    seen.add((at = next));
  }
  if (at !== i) await page.evaluate((i) => window.__co.force(i), i);
  return seen.has(i) || seen.size < 3 || ![...seen].some((j) => j > i);
}

/** Wait until counters and entrances are over. */
async function calm(page: Page) {
  let last = '';
  for (let i = 0; i < 10; i++) {
    await pause(i ? 250 : 450);
    const now = await page.evaluate(() => window.__co.signature());
    if (now === last) break;
    last = now;
  }
}

async function readPage(context: BrowserContext, page: Page, cut: { top: number; bottom: number } | undefined, simple: boolean, live: { bench: Bench; entry: string } | null): Promise<RawPage> {
  let range: { top: number; bottom: number } | undefined;
  await page.evaluate(() => window.__co.iso(null));
  if (cut) range = await page.evaluate((c) => window.__co.lookAt(c), cut);
  else {
    await page.evaluate(() => window.__co.count() && window.__co.frame());
    await calm(page);
  }
  await page.evaluate(() => window.__co.settle());
  if (!cut) await page.evaluate(() => window.__co.count() && window.__co.frame());
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  type Read = { items: RawItem[]; live: boolean; label: string; notes: string };
  // Sliders, canvases, tabs…: what works in the file goes on working on the slide.
  const useful = !!live && !simple && ((await page.evaluate((r) => window.__co.useful(r), range)) as boolean);
  const show = useful ? ((await page.evaluate(() => window.__co.how())) as Omit<LiveShow, 'targets'>) : null;
  const found = show ? await live!.bench.find(show, range).catch((err: Error) => (log.debug(`parts not tried: ${err.message}`), null)) : null;
  await live?.bench.rest();
  let parts = found ?? [];
  const collect = () => page.evaluate(([r, p]) => window.__co.collect(r, p), [range, parts.map((x) => x.targets)] as const) as Promise<Read>;
  let read = await collect();

  const full = { x: 0, y: 0, ...VIEW };
  /** `sketch` = page size, for comparing; else sharp, with what lies behind it left out. */
  const shoot = async (what: unknown, how: { clip?: typeof full; see?: boolean; sketch?: boolean } = {}) => {
    await page.evaluate((w) => window.__co.iso(w), what as any);
    const common = { clip: how.clip ?? full, animations: 'allow', caret: 'initial', timeout: 20_000 } as const;
    return how.sketch
      ? page.screenshot({ ...common, type: 'jpeg', quality: 95, scale: 'css' })
      : page.screenshot({ ...common, type: 'png', omitBackground: !!how.see });
  };
  if (parts.length) {
    const dark = (await page.evaluate(() => window.__co.dark())) as boolean;
    const kept = await working(read.items, parts, show!, live!, dark, shoot);
    // A part that doesn't come up by itself is read like everything else.
    if (kept.length < parts.length) {
      parts = kept;
      read = await collect();
    }
    if (parts.length) read.items = await withParts(read.items, parts, show!, live!.entry, dark, shoot);
  }
  const lost = found ? parts.length < found.length : read.live;
  const base = { ...(read.label ? { label: read.label } : {}), ...(read.notes ? { notes: read.notes } : {}), ...(lost ? { live: true } : {}) };

  // What lies behind the slide, then everything on it but the texts: the measure for what is put together below.
  const behind = await shoot('behind', { sketch: true });
  const wanted = await shoot('flat', { sketch: true });
  const still = parts.length ? await shoot('still', { sketch: true }) : wanted;
  const flatten = async (): Promise<RawPage> => {
    const items = read.items.filter((i) => i.kind === 'text' || i.kind === 'table' || i.kind === 'live');
    const one = await flatColor(still);
    return { ...base, surface: one ?? (await meanColor(still)), ...(one ? {} : { backdrop: (await pack(await shoot(parts.length ? 'still' : 'flat')))! }), items, flat: !one };
  };
  const pictures = read.items.filter((i): i is RawPicture => i.kind === 'picture');
  const small = pictures.filter((p) => p.box.w * p.box.h < VIEW.width * VIEW.height * 0.35);
  if (simple || small.length > MAX_PICTURES) return done(page, await flatten());

  // The bottom of the page: colors and pictures from edge to edge.
  let surface = await flatColor(behind);
  const layers: { input: Buffer; left: number; top: number }[] = [];
  if (!surface) layers.push({ input: await shoot('behind'), left: 0, top: 0 });
  surface ??= await meanColor(behind);
  const items: RawItem[] = [];
  const area = range ?? { top: 0, bottom: VIEW.height };
  let bottom = true;
  for (const item of read.items) {
    const b = item.box;
    const covers = b.x <= 2 && b.x + b.w >= VIEW.width - 2 && b.y <= area.top + 2 && b.y + b.h >= area.bottom - 2;
    if (item.kind === 'shape' && bottom && covers && !item.opacity && item.fill.length === 7 && !item.stroke && item.shape === 'rect') {
      surface = item.fill;
      layers.length = 0;
      continue;
    }
    if (item.kind !== 'picture') {
      items.push(item);
      if (item.kind !== 'text') bottom = false;
      continue;
    }
    const png = await shoot(item.shot, { clip: { x: b.x, y: b.y, width: b.w, height: b.h }, see: true });
    if (bottom && (covers || b.w * b.h > VIEW.width * VIEW.height * 0.45)) {
      layers.push({ input: png, left: Math.round(b.x * SHOT_SCALE), top: Math.round(b.y * SHOT_SCALE) });
      continue;
    }
    const bytes = await pack(png);
    if (bytes) items.push({ ...item, bytes });
  }
  const ground = await groundOf(surface, layers);
  const out: RawPage = { ...base, ...ground, items };
  // Put together again, it must look like the original; else the original's picture stays whole behind the texts.
  const off = await difference(wanted, await compose(context, out));
  if (off > 0.05) {
    log.debug(`page kept as one picture (${Math.round(off * 100)}% off)`);
    return done(page, await flatten());
  }
  return done(page, out);
}

type Shoot = (what: unknown, how?: { clip?: { x: number; y: number; width: number; height: number }; see?: boolean }) => Promise<Buffer>;

/** px around a working part. */
const PART_ROOM = 16;

/** The pictures that make up one working part, as one see-through picture and the place it takes. */
async function partPicture(items: RawItem[], n: number, shoot: Shoot): Promise<{ box: RawPicture['box']; bytes: Buffer } | null> {
  const own = items.filter((i): i is RawPicture => i.kind === 'picture' && i.live === n);
  if (!own.length) return null;
  // With some room around it: used, its texts may grow a line, its buttons a shadow.
  const x = Math.max(0, Math.floor(Math.min(...own.map((i) => i.box.x)) - PART_ROOM));
  const y = Math.max(0, Math.floor(Math.min(...own.map((i) => i.box.y)) - PART_ROOM));
  const right = Math.min(VIEW.width, Math.ceil(Math.max(...own.map((i) => i.box.x + i.box.w)) + PART_ROOM));
  const bottom = Math.min(VIEW.height, Math.ceil(Math.max(...own.map((i) => i.box.y + i.box.h)) + PART_ROOM));
  const box = { x, y, w: right - x, h: bottom - y };
  const layers: { input: Buffer; left: number; top: number }[] = [];
  for (const i of own)
    layers.push({
      input: await shoot(i.shot, { clip: { x: i.box.x, y: i.box.y, width: i.box.w, height: i.box.h }, see: true }),
      left: Math.round((i.box.x - x) * SHOT_SCALE),
      top: Math.round((i.box.y - y) * SHOT_SCALE),
    });
  return { box, bytes: await stack({ width: Math.round(box.w * SHOT_SCALE), height: Math.round(box.h * SHOT_SCALE) }, '#00000000', layers) };
}

/** The parts that look right in a frame of their own. */
async function working(items: RawItem[], parts: FoundPart[], show: Omit<LiveShow, 'targets'>, live: { bench: Bench }, dark: boolean, shoot: Shoot): Promise<FoundPart[]> {
  const list: (FoundPart & { box: RawPicture['box']; bytes: Buffer })[] = [];
  for (const [n, p] of parts.entries()) {
    const picture = await partPicture(items, n, shoot);
    if (picture) list.push({ ...p, ...picture });
  }
  const ok = await live.bench.check(show, list, dark).catch((err: Error) => (log.debug(`parts not checked: ${err.message}`), [] as boolean[]));
  await live.bench.rest();
  return parts.filter((p) => list.some((x, i) => ok[i] && x.targets === p.targets));
}

/** Each part as one item, where the topmost of its pictures was. */
async function withParts(items: RawItem[], parts: FoundPart[], show: Omit<LiveShow, 'targets'>, entry: string, dark: boolean, shoot: Shoot): Promise<RawItem[]> {
  let out = items;
  for (const [n, p] of parts.entries()) {
    const picture = await partPicture(items, n, shoot);
    const mine = (i: RawItem) => i.kind === 'picture' && i.live === n;
    const last = out.map(mine).lastIndexOf(true);
    const bytes = picture && (await pack(picture.bytes));
    if (!picture || !bytes) continue;
    const item: RawLive = { kind: 'live', name: p.name || (p.media ? 'Animation' : 'Interactive'), box: picture.box, bytes, entry, show: { ...show, targets: p.targets }, ...(dark ? { dark } : {}) };
    // Texts in the empty places of its box lie above it, else they couldn't be clicked.
    const b = item.box;
    const over = (i: RawItem, k: number) => k < last && (i.kind === 'text' || i.kind === 'table') && i.box.x < b.x + b.w && i.box.x + i.box.w > b.x && i.box.y < b.y + b.h && i.box.y + i.box.h > b.y;
    const texts = out.filter(over);
    out = out.flatMap((i, k) => (k === last ? [item, ...texts] : mine(i) || over(i, k) ? [] : [i]));
  }
  return out;
}

type Ground = { surface: string; backdrop?: Buffer };
/** Slides of a deck often share their background: it is put together once. */
const grounds = new Map<string, Ground>();
async function groundOf(color: string, layers: { input: Buffer; left: number; top: number }[]): Promise<Ground> {
  if (!layers.length) return { surface: color };
  const hash = createHash('sha1').update(color);
  for (const l of layers) hash.update(`${l.left},${l.top}`).update(l.input);
  const key = hash.digest('hex');
  let out = grounds.get(key);
  if (!out) {
    const png = await stack({ width: VIEW.width * SHOT_SCALE, height: VIEW.height * SHOT_SCALE }, color, layers);
    const one = await flatColor(png);
    out = one ? { surface: one } : { surface: await meanColor(png), backdrop: (await pack(png))! };
    if (grounds.size > 12) grounds.clear();
    grounds.set(key, out);
  }
  return out;
}

async function done(page: Page, out: RawPage): Promise<RawPage> {
  await page.evaluate(() => (window.__co.iso(null), window.__co.cameraOff()));
  return out;
}

const url = (b: Buffer) => `data:image/webp;base64,${b.toString('base64')}`;

/** The page's elements (without texts) drawn the way a slide draws them. */
async function compose(context: BrowserContext, page: RawPage): Promise<Buffer> {
  const sheet = await context.newPage();
  try {
    const el = (i: RawItem) => {
      const at = `position:absolute;left:${i.box.x}px;top:${i.box.y}px;width:${i.box.w}px;height:${i.box.h}px;opacity:${i.opacity ?? 1};box-sizing:border-box;`;
      if ((i.kind === 'picture' || i.kind === 'live') && i.bytes) return `<img src="${url(i.bytes)}" style="${at}">`;
      if (i.kind === 'shape') {
        const r = i.shape === 'circle' ? '50%' : i.shape === 'pill' ? '9999px' : `${i.radius ?? 0}px`;
        return `<div style="${at}background:${i.fill || 'none'};border-radius:${r};${i.stroke ? `box-shadow:inset 0 0 0 ${i.strokeW ?? 1}px ${i.stroke}` : ''}"></div>`;
      }
      if (i.kind === 'table') {
        let y = 0;
        const rows = i.rows.map((_, n) => {
          const look = n ? i.design.rows[(n - 1) % i.design.rows.length] : i.design.head;
          const row = `<div style="position:absolute;left:0;right:0;top:${y}px;height:${look.h}px;box-sizing:border-box;background:${look.fill || 'none'};border-bottom:1px solid ${i.design.line || 'transparent'}"></div>`;
          y += look.h;
          return row;
        });
        return `<div style="${at}">${rows.join('')}</div>`;
      }
      return '';
    };
    await sheet.setContent(
      `<body style="margin:0;overflow:hidden;background:${page.surface}">${page.backdrop ? `<img src="${url(page.backdrop)}" style="position:absolute;inset:0;width:100%;height:100%">` : ''}${page.items.map(el).join('')}`,
      { waitUntil: 'load' },
    );
    return await sheet.screenshot({ type: 'jpeg', quality: 95, scale: 'css' });
  } catch (err) {
    throw err instanceof Error ? err : new ServiceUnavailableException('The page could not be put together.');
  } finally {
    await sheet.close().catch(() => undefined);
  }
}
