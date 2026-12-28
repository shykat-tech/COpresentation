import { BadRequestException, Injectable, Logger, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { promises as dns } from 'dns';
import { isIP } from 'net';
import sharp from 'sharp';
import type { Browser, BrowserContext, BrowserServer, Page } from 'playwright';
import type { PageSection } from '@pm-deck/shared';
import { guardMemory } from './memory-guard';

// Pictures are rarely the same twice: don't keep them in memory, and work on one at a time.
sharp.cache(false);
sharp.concurrency(1);

export const VIEWPORT = { width: 1440, height: 900 };
/** Very long pages are cut here so screenshots stay a sensible size. */
const MAX_PAGE_HEIGHT = 16000;
/** …and here when a page was too heavy the first time. */
const SHORT_PAGE_HEIGHT = 5400;
/** A long page is photographed in pieces this tall and put together afterwards: one big picture takes far more memory. */
const SLICE_HEIGHT = 1800;
/** The browser is closed after this long without work: it holds memory the server (640 MB for the whole API) needs. */
const IDLE_MS = 30_000;
/** One try at a page may take this long; a page that hangs must not hold up the others. */
const TRY_MS = 90_000;

/** Chromium with a small footprint: one process per page, small caches, no GPU process. */
const LEAN_ARGS = [
  '--disable-dev-shm-usage',
  '--disable-features=IsolateOrigins,site-per-process',
  '--disable-site-isolation-trials',
  '--renderer-process-limit=1',
  '--js-flags=--max-old-space-size=256',
  '--disable-gpu',
  '--mute-audio',
  '--num-raster-threads=1',
  '--force-gpu-mem-available-mb=64',
];

/** The picture came out empty: some sites draw nothing at all without 3D graphics. */
class BlankPage extends Error {}

/** The page or the whole browser died (nearly always: out of memory), or it hung. */
const isCrash = (e: unknown) =>
  e instanceof Error && /crashed|has been closed|browser closed|browser has disconnected|Target closed|Unable to capture screenshot|took too long/i.test(e.message);

export interface Capture {
  title: string;
  finalUrl: string;
  image: Buffer;
  pageSize: { width: number; height: number };
  sections: PageSection[];
}

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith('::ffff:')) return isPrivateAddress(v6.slice(7));
  return v6 === '::' || v6 === '::1' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe8') ||
    v6.startsWith('fe9') || v6.startsWith('fea') || v6.startsWith('feb');
}

/**
 * The API screenshots links people paste, so make sure a link can't be used to reach
 * machines on our own network (localhost, cloud metadata, office LAN).
 */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BadRequestException('That isn’t a web address. It should look like https://example.com');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new BadRequestException('Use a web address that starts with https:// or http://');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new BadRequestException('That link points to a private network. Use a public web page.');
  }
  let addresses: string[];
  try {
    addresses = isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map((a) => a.address);
  } catch {
    throw new BadRequestException(`We couldn’t find ${host}. Check the link for typos.`);
  }
  if (!addresses.length || addresses.some(isPrivateAddress)) {
    throw new BadRequestException('That link points to a private network. Use a public web page.');
  }
  return url;
}

/** Runs in the page: split it into its main vertical blocks. */
function findSections(maxHeight: number) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const sy = window.scrollY;
  const wide = (el: Element) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return (
      r.width >= vw * 0.6 && r.height >= 80 && cs.display !== 'none' && cs.visibility !== 'hidden' &&
      cs.position !== 'fixed' && cs.position !== 'sticky'
    );
  };
  const split = (el: Element, depth: number): Element[] => {
    const kids = Array.from(el.children).filter(wide);
    if (!kids.length) return [el];
    if (kids.length === 1 && depth < 14) return split(kids[0], depth + 1);
    return kids.flatMap((k) =>
      k.getBoundingClientRect().height > vh * 2.2 && depth < 14 ? split(k, depth + 1) : [k],
    );
  };
  const clean = (s: string | null | undefined, n: number) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  return split(document.body, 0)
    .map((el) => {
      const r = el.getBoundingClientRect();
      const y = Math.max(0, Math.round(r.top + sy));
      const height = Math.round(Math.min(r.height, maxHeight - y));
      const heading = el.querySelector('h1, h2, h3, [role="heading"]');
      return {
        box: { x: 0, y, width: vw, height },
        tag: el.tagName.toLowerCase() + (el.id ? `#${el.id}` : ''),
        heading: clean(heading?.textContent, 90),
        text: clean((el as HTMLElement).innerText, 160),
      };
    })
    .filter((s) => s.box.height >= 120 && s.box.y < maxHeight)
    .sort((a, b) => a.box.y - b.box.y)
    // Wrappers often produce the same block twice a pixel apart: keep the first.
    .filter((s, i, all) => {
      const prev = all[i - 1];
      return !prev || Math.abs(prev.box.y - s.box.y) > 24 || Math.abs(prev.box.height - s.box.height) > 24;
    })
    .slice(0, 40);
}

type Slice = { input: Buffer; top: number; left: number };
type Shots = { slices: Slice[]; height: number; sections: PageSection[] };

/** One flat color from edge to edge. */
async function isBlank(image: Buffer): Promise<boolean> {
  const { channels } = await sharp(image).stats();
  return channels.every((c) => c.stdev < 1.5);
}

@Injectable()
export class ScreenshotService implements OnModuleDestroy {
  private readonly log = new Logger('Screenshots');
  private browser: Promise<Browser> | null = null;
  /** The running browser's process (it can be killed at once, unlike a polite close). */
  private server: BrowserServer | null = null;
  /** The running browser was started without 3D (WebGL). */
  private flat = false;
  private idle: NodeJS.Timeout | null = null;
  /** Pages are opened one at a time: two heavy ones together don't fit in the server's memory. */
  private last: Promise<unknown> = Promise.resolve();
  private waiting = 0;

  async onModuleDestroy() {
    await this.closeBrowser();
  }

  /** Killed, not closed: a browser that ran out of memory may never answer a polite request. */
  private async closeBrowser() {
    await this.browser?.catch(() => undefined); // still starting: wait, so it isn't left behind
    const server = this.server;
    this.browser = null;
    this.server = null;
    await server?.kill().catch(() => undefined);
  }

  private async getBrowser(flat: boolean): Promise<Browser> {
    if (this.browser && (this.flat !== flat || !(await this.browser.catch(() => null))?.isConnected())) await this.closeBrowser();
    this.flat = flat;
    this.browser ??= import('playwright')
      .then(async ({ chromium }) => {
        this.server = await chromium.launchServer({ args: flat ? [...LEAN_ARGS, '--disable-3d-apis'] : LEAN_ARGS });
        return chromium.connect(this.server.wsEndpoint());
      })
      .catch((err: Error) => {
        this.browser = null;
        this.log.error(err.message);
        throw new ServiceUnavailableException(
          /Executable doesn't exist/i.test(err.message)
            ? 'Screenshots aren’t set up on the server. An admin needs to install the browser (npm run browsers -w @pm-deck/api).'
            : 'The screenshot tool didn’t start. Try again in a minute.',
        );
      });
    return this.browser;
  }

  /**
   * Run `job` when it is its turn. When the page crashes the browser (or comes out blank), a new one tries again;
   * the last try is without 3D graphics, which take the most memory. `attempt` (0, 1, 2) lets the job ask for less.
   */
  private take<T>(host: string, tries: number, job: (browser: Browser, attempt: number) => Promise<T>, limit = TRY_MS): Promise<T> {
    const run = async (): Promise<T> => {
      if (this.idle) clearTimeout(this.idle);
      try {
        for (let attempt = 0; ; attempt++) {
          let timer: NodeJS.Timeout | undefined;
          const late = new Promise<never>((_, no) => {
            timer = setTimeout(() => no(new Error('The page took too long')), limit);
          });
          const unguard = guardMemory(() => {
            this.log.warn(`${host}: nearly out of memory, stopping the browser`);
            void this.server?.kill().catch(() => undefined);
          });
          const work = this.getBrowser(attempt === tries - 1).then((b) => job(b, attempt));
          work.catch(() => undefined); // when `late` wins, its own failure has nobody listening
          try {
            return await Promise.race([work, late]);
          } catch (err) {
            if (!isCrash(err) && !(err instanceof BlankPage)) throw err;
            this.log.warn(`${host}, try ${attempt + 1} of ${tries}: ${(err as Error).message.split('\n')[0]}`);
            await this.closeBrowser();
            if (attempt + 1 >= tries) {
              throw new ServiceUnavailableException(tooHeavy(host));
            }
          } finally {
            clearTimeout(timer);
            unguard();
          }
        }
      } finally {
        this.waiting--;
        if (!this.waiting) {
          this.idle = setTimeout(() => void this.closeBrowser(), IDLE_MS);
          this.idle.unref();
        }
      }
    };
    this.waiting++;
    const result = this.last.then(run);
    this.last = result.catch(() => undefined);
    return result;
  }

  /** Open a public URL in a fresh browser context (redirects re-checked) and run `fn` on the page. */
  private async withPage<T>(rawUrl: string, tries: number, fn: (page: Page, attempt: number) => Promise<T>): Promise<T> {
    const url = await assertPublicUrl(rawUrl);
    return this.take(url.hostname, tries, async (browser, attempt) => {
      const context = await browser.newContext({
        viewport: VIEWPORT,
        deviceScaleFactor: 1,
        userAgent:
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      });
      try {
        const page = await context.newPage();
        // Re-check every top-level navigation, so a redirect can't lead to a private address.
        await page.route('**/*', async (route) => {
          const req = route.request();
          if (req.isNavigationRequest() && req.frame() === page.mainFrame()) {
            try {
              await assertPublicUrl(req.url());
            } catch {
              return route.abort('blockedbyclient').catch(() => undefined);
            }
          }
          // Videos take a lot of memory and only show their poster in a still anyway.
          if (req.resourceType() === 'media') return route.abort().catch(() => undefined);
          return route.continue().catch(() => undefined);
        });
        try {
          await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 30000 });
        } catch (err) {
          if (isCrash(err)) throw err;
          // Slow sites: carry on with whatever has loaded; otherwise explain what went wrong.
          const loaded = await page
            .evaluate(() => (document.body?.innerText ?? '').trim().length)
            .catch(() => 0);
          if (!(err instanceof Error && err.name === 'TimeoutError' && loaded > 200)) throw friendlyNavError(err, url);
        }
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
        return await fn(page, attempt);
      } finally {
        await context.close().catch(() => undefined);
      }
    });
  }

  /**
   * The whole page as one picture. A page too heavy for that is photographed one screen at a time while scrolling
   * down (whatever was taken before a crash counts), and as a last resort without 3D graphics.
   */
  async capture(rawUrl: string): Promise<Capture> {
    const { slices, ...shot } = await this.withPage(rawUrl, 3, async (page, attempt) => {
      const max = attempt ? SHORT_PAGE_HEIGHT : MAX_PAGE_HEIGHT;
      // Sites with an intro keep the page one screen tall until it has played.
      await page
        .waitForFunction(() => document.documentElement.scrollHeight > window.innerHeight * 1.2, undefined, { timeout: 10000 })
        .catch((err) => {
          if (isCrash(err)) throw err;
        });
      const { slices, height, sections } = attempt ? await this.screens(page, max) : await this.wholePage(page, max);
      if ((await Promise.all(slices.map((x) => isBlank(x.input)))).every(Boolean)) throw new BlankPage('The picture came out blank');
      return {
        // The page may be gone by now (see `screens`); the address and title are extras.
        title: (await page.title().catch(() => '')).trim(),
        finalUrl: page.url(),
        pageSize: { width: VIEWPORT.width, height },
        sections,
        slices,
      };
    });
    const image = await sharp({ create: { ...shot.pageSize, channels: 3, background: '#ffffff' } })
      .composite(slices)
      .jpeg({ quality: 80 })
      .toBuffer();
    return { ...shot, image };
  }

  private async wholePage(page: Page, max: number): Promise<Shots> {
    // Scroll through once so lazy-loaded images and scroll animations render.
    await page.evaluate(async (max) => {
      const step = window.innerHeight * 0.8;
      for (let y = 0; y < Math.min(document.documentElement.scrollHeight, max); y += step) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 120));
      }
      window.scrollTo(0, 0);
    }, max);
    await page.waitForTimeout(700);
    const fullHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    const height = Math.max(VIEWPORT.height, Math.min(fullHeight, max));
    const sections = await page.evaluate(findSections, height);
    const slices: Slice[] = [];
    for (let y = 0; y < height; y += SLICE_HEIGHT) {
      const clip = { x: 0, y, width: VIEWPORT.width, height: Math.min(SLICE_HEIGHT, height - y) };
      slices.push({ input: await page.screenshot({ type: 'jpeg', quality: 90, fullPage: true, clip }), top: y, left: 0 });
    }
    return { slices, height, sections };
  }

  private async screens(page: Page, max: number): Promise<Shots> {
    await page.waitForTimeout(700);
    const sections = await page.evaluate(findSections, max);
    const slices: Slice[] = [];
    try {
      for (let y = 0; y < max; y += VIEWPORT.height) {
        const top = await page.evaluate(async (y) => {
          window.scrollTo({ top: y, behavior: 'instant' });
          // Bars that stay on screen belong to the first picture only.
          if (y)
            for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
              const { position } = getComputedStyle(el);
              if (position === 'fixed' || (position === 'sticky' && el.offsetHeight < 200)) el.style.setProperty('visibility', 'hidden', 'important');
            }
          await new Promise((r) => setTimeout(r, 500));
          return Math.round(window.scrollY);
        }, y);
        if (slices.length && top <= slices[slices.length - 1].top) break; // the end of the page
        slices.push({ input: await page.screenshot({ type: 'jpeg', quality: 90 }), top, left: 0 });
      }
    } catch (err) {
      if (!isCrash(err) || !slices.length) throw err;
      this.log.warn(`${page.url()}: kept the first ${slices.length} screens (${(err as Error).message.split('\n')[0]})`);
      await this.closeBrowser();
    }
    const height = slices[slices.length - 1].top + VIEWPORT.height;
    return {
      slices,
      height,
      sections: sections
        .filter((s) => height - s.box.y >= 120)
        .map((s) => ({ ...s, box: { ...s.box, height: Math.min(s.box.height, height - s.box.y) } })),
    };
  }

  /**
   * A still of a page at a given size (a prototype's or page's preview on a slide). Every request is checked
   * against private addresses, not only navigations. `own`: an origin answered by `serve` instead of the network
   * (an uploaded design, read from storage); `settle`: extra time for pages that draw late (Figma).
   */
  async still(
    rawUrl: string,
    size: { width: number; height: number },
    opts: { own?: string; serve?: (file: string) => Promise<{ body: Buffer; type: string } | null>; settle?: number } = {},
  ): Promise<Buffer> {
    const own = opts.own;
    const host = own ? 'This design' : (await assertPublicUrl(rawUrl)).hostname;
    return this.take(host, 2, async (browser) => {
      const context = await browser.newContext({
        viewport: size,
        deviceScaleFactor: size.width < 600 ? 2 : 1,
        userAgent:
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      });
      const checked = new Map<string, Promise<boolean>>();
      const allowed = (u: string) => {
        const host = new URL(u).host;
        if (!checked.has(host)) checked.set(host, assertPublicUrl(u).then(() => true, () => false));
        return checked.get(host)!;
      };
      try {
        const page = await context.newPage();
        await page.route('**/*', async (route) => {
          const u = route.request().url();
          if (own && u.startsWith(own) && opts.serve) {
            const f = await opts.serve(decodeURIComponent(u.slice(own.length).split(/[?#]/)[0])).catch(() => null);
            return route.fulfill(f ? { status: 200, body: f.body, contentType: f.type } : { status: 404, body: '' }).catch(() => undefined);
          }
          if (/^(data|blob):/.test(u)) return route.continue().catch(() => undefined);
          if (!/^https?:/.test(u) || !(await allowed(u))) return route.abort('blockedbyclient').catch(() => undefined);
          return route.continue().catch(() => undefined);
        });
        const url = own ? own + rawUrl : rawUrl;
        try {
          await page.goto(url, { waitUntil: 'load', timeout: 30000 });
        } catch (err) {
          if (isCrash(err)) throw err;
          if (!(err instanceof Error && err.name === 'TimeoutError')) throw friendlyNavError(err, new URL(url));
        }
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
        await page.waitForTimeout(opts.settle ?? 800);
        return await page.screenshot({ type: 'jpeg', quality: 82 });
      } finally {
        await context.close().catch(() => undefined);
      }
    });
  }

  /**
   * A private page for reading a file (deck import): everything under `own` is answered by `serve`, other addresses only
   * when they are public, no live connections. `fn` may be run again after a crash (`attempt`), so it keeps its progress.
   */
  workshop<T>(
    label: string,
    opts: { own: string; serve: (file: string) => Promise<{ body: Buffer; type: string } | null>; viewport: { width: number; height: number }; scale: number; limit: number },
    fn: (context: BrowserContext, attempt: number) => Promise<T>,
  ): Promise<T> {
    return this.take(
      label,
      3,
      async (browser, attempt) => {
        const context = await browser.newContext({ viewport: opts.viewport, deviceScaleFactor: opts.scale, reducedMotion: 'reduce', serviceWorkers: 'block' });
        const checked = new Map<string, Promise<boolean>>();
        const allowed = (u: string) => {
          const host = new URL(u).host;
          if (!checked.has(host)) checked.set(host, assertPublicUrl(u).then(() => true, () => false));
          return checked.get(host)!;
        };
        try {
          await context.routeWebSocket(/.*/, (ws) => ws.close());
          await context.route('**/*', async (route) => {
            const u = route.request().url();
            if (u.startsWith(opts.own)) {
              let file = u.slice(opts.own.length).split(/[?#]/)[0];
              try {
                file = decodeURIComponent(file);
              } catch {
                /* a stray %: as it is */
              }
              const f = await opts.serve(file).catch(() => null);
              return route
                .fulfill(f ? { status: 200, body: f.body, contentType: f.type, headers: { 'access-control-allow-origin': '*' } } : { status: 404, body: '' })
                .catch(() => undefined);
            }
            if (/^(data|blob):/.test(u)) return route.continue().catch(() => undefined);
            if (!/^https?:/.test(u) || !(await allowed(u))) return route.abort('blockedbyclient').catch(() => undefined);
            return route.continue().catch(() => undefined);
          });
          return await fn(context, attempt);
        } finally {
          await context.close().catch(() => undefined);
        }
      },
      opts.limit,
    );
  }

  /** Read a page for research: visible text, description, brand colour, logo and an "about" link. */
  read(rawUrl: string): Promise<PageRead> {
    return this.withPage(rawUrl, 2, async (page) => {
      await page.waitForTimeout(500);
      const data = await page.evaluate(readPage, MAX_TEXT);
      return { ...data, url: page.url() };
    });
  }
}

const tooHeavy = (host: string) => `${host} is too heavy for our screenshot tool. Large videos and 3D effects are the usual reason.`;
const tooSlow = (host: string) => `${host} took too long to open. The site may be slow or down right now.`;
const couldntOpen = (host: string) => `We couldn’t open ${host}. Check that the link works in your browser.`;

/** References that failed before the messages were written for people keep the browser's own text: say it plainly. */
export function plainShotError(stored: string, url: string): string {
  const host = URL.canParse(url) ? new URL(url).hostname : 'This page';
  if (/crashed|Protocol error|has been closed|browser closed|too heavy/i.test(stored)) return tooHeavy(host);
  if (/^Could not open /.test(stored)) return couldntOpen(host);
  if (/^page\.goto: Timeout/.test(stored)) return tooSlow(host);
  if (/^(page|browser|browserContext|frame|route|locator)\.\w+:|^Could not \w+ .*: /.test(stored)) return SHOT_FAILED;
  return stored;
}
export const SHOT_FAILED = 'Something went wrong while taking the screenshot.';

function friendlyNavError(err: unknown, url: URL): BadRequestException {
  const msg = err instanceof Error ? err.message : String(err);
  const host = url.hostname;
  if (/Timeout/i.test(msg)) return new BadRequestException(tooSlow(host));
  if (/ERR_NAME_NOT_RESOLVED/.test(msg)) return new BadRequestException(`We couldn’t find ${host}. Check the link for typos.`);
  if (/ERR_CONNECTION|ERR_SSL|ERR_CERT/.test(msg)) return new BadRequestException(`${host} didn’t let us connect. The site may be down or blocking automatic visits.`);
  if (/blockedbyclient/i.test(msg)) return new BadRequestException('That link leads to a private network. Use a public web page.');
  new Logger('Screenshots').warn(`${host}: ${msg.split('\n')[0]}`);
  return new BadRequestException(couldntOpen(host));
}

export interface PageRead {
  url: string;
  title: string;
  description: string;
  text: string;
  brandColor?: string;
  logoUrl?: string;
  aboutUrl?: string;
}

const MAX_TEXT = 12000;

/** Runs in the page. */
function readPage(maxText: number) {
  const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
  const meta = (sel: string) => clean(document.querySelector<HTMLMetaElement>(sel)?.content);

  // Brand colour: the most-used saturated colour on buttons, links, headings and the header.
  const toRgb = (c: string) => {
    const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(c);
    if (!m || (m[4] !== undefined && Number(m[4]) < 0.6)) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  };
  const hsl = ([r, g, b]: number[]) => {
    const [R, G, B] = [r / 255, g / 255, b / 255];
    const max = Math.max(R, G, B);
    const min = Math.min(R, G, B);
    const l = (max + min) / 2;
    const s = max === min ? 0 : l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min);
    return { s, l };
  };
  const score = new Map<string, number>();
  const add = (c: string, weight: number) => {
    const rgb = toRgb(c);
    if (!rgb) return;
    const { s, l } = hsl(rgb);
    if (s < 0.3 || l < 0.12 || l > 0.88) return;
    const key = '#' + rgb.map((v) => Math.min(255, Math.round(v / 8) * 8).toString(16).padStart(2, '0').slice(-2)).join('');
    score.set(key, (score.get(key) ?? 0) + weight);
  };
  const els = Array.from(
    document.querySelectorAll('a, button, [class*="btn"], [class*="button"], header, nav, h1, h2, h3'),
  ).slice(0, 600);
  for (const el of els) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    add(cs.backgroundColor, Math.min(r.width * r.height, 30000) / 300);
    add(cs.color, 4);
    add(cs.borderTopColor, 1);
  }
  const theme = meta('meta[name="theme-color"]');
  const ranked = [...score.entries()].sort((a, b) => b[1] - a[1]);
  const brandColor = ranked[0]?.[0] ?? (/^#[0-9a-f]{6}$/i.test(theme) ? theme : undefined);

  // Logo: an image in the header/nav that looks like a logo.
  const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('header img, nav img, [class*="logo"] img, img[class*="logo"], img[alt*="logo" i], img[src*="logo" i]'));
  const logo = imgs.find((i) => /logo/i.test(`${i.className} ${i.alt} ${i.src} ${i.parentElement?.className ?? ''}`)) ?? imgs[0];

  const about = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).find(
    (a) =>
      a.hostname === location.hostname &&
      /about|who-we-are|company|profile|our-story/i.test(`${a.pathname} ${a.textContent ?? ''}`) &&
      a.pathname !== location.pathname,
  );

  return {
    title: clean(document.title),
    description: meta('meta[name="description"]') || meta('meta[property="og:description"]'),
    text: clean(document.body?.innerText).slice(0, maxText),
    brandColor,
    logoUrl: [logo?.currentSrc, logo?.src].find((u) => u && /^https?:\/\//.test(u) && u.length < 2000),
    aboutUrl: about?.href,
  };
}
