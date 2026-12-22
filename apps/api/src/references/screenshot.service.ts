import { BadRequestException, Injectable, Logger, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { promises as dns } from 'dns';
import { isIP } from 'net';
import type { Browser, Page } from 'playwright';
import type { PageSection } from '@pm-deck/shared';

export const VIEWPORT = { width: 1440, height: 900 };
/** Very long pages are cut here so screenshots stay a sensible size. */
const MAX_PAGE_HEIGHT = 16000;
const MAX_PARALLEL = 2;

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
    throw new BadRequestException('That is not a valid link');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new BadRequestException('Only http and https links are supported');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new BadRequestException('Links to private addresses are not allowed');
  }
  let addresses: string[];
  try {
    addresses = isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map((a) => a.address);
  } catch {
    throw new BadRequestException(`Could not find ${host}. Check the link.`);
  }
  if (!addresses.length || addresses.some(isPrivateAddress)) {
    throw new BadRequestException('Links to private addresses are not allowed');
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

@Injectable()
export class ScreenshotService implements OnModuleDestroy {
  private readonly log = new Logger('Screenshots');
  private browser: Promise<Browser> | null = null;
  private running = 0;
  private queue: (() => void)[] = [];

  async onModuleDestroy() {
    if (this.browser) await (await this.browser).close().catch(() => undefined);
  }

  private async getBrowser(): Promise<Browser> {
    this.browser ??= import('playwright')
      .then(({ chromium }) => chromium.launch({ args: ['--disable-dev-shm-usage'] }))
      .catch((err: Error) => {
        this.browser = null;
        this.log.error(err.message);
        throw new ServiceUnavailableException(
          'The screenshot browser is not installed on the API server. Run: npm run browsers -w @pm-deck/api',
        );
      });
    const browser = await this.browser;
    if (!browser.isConnected()) {
      this.browser = null;
      return this.getBrowser();
    }
    return browser;
  }

  private async slot<T>(fn: () => Promise<T>): Promise<T> {
    if (this.running >= MAX_PARALLEL) await new Promise<void>((r) => this.queue.push(r));
    this.running++;
    try {
      return await fn();
    } finally {
      this.running--;
      this.queue.shift()?.();
    }
  }

  /** Open a public URL in a fresh browser context (redirects re-checked) and run `fn` on the page. */
  private withPage<T>(rawUrl: string, fn: (page: Page) => Promise<T>): Promise<T> {
    return this.slot(async () => {
      const url = await assertPublicUrl(rawUrl);
      const browser = await this.getBrowser();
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
              return route.abort('blockedbyclient');
            }
          }
          return route.continue();
        });
        try {
          await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 30000 });
        } catch (err) {
          // Slow sites: carry on with whatever has loaded; otherwise explain what went wrong.
          const loaded = await page
            .evaluate(() => (document.body?.innerText ?? '').trim().length)
            .catch(() => 0);
          if (!(err instanceof Error && err.name === 'TimeoutError' && loaded > 200)) throw friendlyNavError(err, url);
        }
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
        return await fn(page);
      } finally {
        await context.close().catch(() => undefined);
      }
    });
  }

  capture(rawUrl: string): Promise<Capture> {
    return this.withPage(rawUrl, async (page) => {
      // Scroll through once so lazy-loaded images and scroll animations render.
      await page.evaluate(async (max) => {
        const step = window.innerHeight * 0.8;
        for (let y = 0; y < Math.min(document.documentElement.scrollHeight, max); y += step) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 120));
        }
        window.scrollTo(0, 0);
      }, MAX_PAGE_HEIGHT);
      await page.waitForTimeout(700);

      const fullHeight = await page.evaluate(() => document.documentElement.scrollHeight);
      const height = Math.max(VIEWPORT.height, Math.min(fullHeight, MAX_PAGE_HEIGHT));
      const sections = await page.evaluate(findSections, height);
      const image = await page.screenshot({
        type: 'jpeg',
        quality: 80,
        fullPage: true,
        clip: { x: 0, y: 0, width: VIEWPORT.width, height },
      });
      return {
        title: (await page.title()).trim(),
        finalUrl: page.url(),
        image,
        pageSize: { width: VIEWPORT.width, height },
        sections,
      };
    });
  }

  /**
   * A still of a page at a given size (a prototype's or page's preview on a slide). Every request is checked
   * against private addresses, not only navigations. `own`: an origin answered by `serve` instead of the network
   * (an uploaded design, read from storage); `settle`: extra time for pages that draw late (Figma).
   */
  still(
    rawUrl: string,
    size: { width: number; height: number },
    opts: { own?: string; serve?: (file: string) => Promise<{ body: Buffer; type: string } | null>; settle?: number } = {},
  ): Promise<Buffer> {
    return this.slot(async () => {
      const own = opts.own;
      if (!own) await assertPublicUrl(rawUrl);
      const browser = await this.getBrowser();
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
            return f ? route.fulfill({ status: 200, body: f.body, contentType: f.type }) : route.fulfill({ status: 404, body: '' });
          }
          if (/^(data|blob):/.test(u)) return route.continue();
          if (!/^https?:/.test(u) || !(await allowed(u))) return route.abort('blockedbyclient');
          return route.continue();
        });
        const url = own ? own + rawUrl : rawUrl;
        try {
          await page.goto(url, { waitUntil: 'load', timeout: 30000 });
        } catch (err) {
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

  /** Read a page for research: visible text, description, brand colour, logo and an "about" link. */
  read(rawUrl: string): Promise<PageRead> {
    return this.withPage(rawUrl, async (page) => {
      await page.waitForTimeout(500);
      const data = await page.evaluate(readPage, MAX_TEXT);
      return { ...data, url: page.url() };
    });
  }
}

function friendlyNavError(err: unknown, url: URL): BadRequestException {
  const msg = err instanceof Error ? err.message : String(err);
  const host = url.hostname;
  if (/Timeout/i.test(msg)) return new BadRequestException(`${host} didn’t respond in time. Try again in a minute.`);
  if (/ERR_NAME_NOT_RESOLVED/.test(msg)) return new BadRequestException(`Could not find ${host}. Check the link.`);
  if (/ERR_CONNECTION|ERR_SSL|ERR_CERT/.test(msg)) return new BadRequestException(`Could not connect to ${host}.`);
  if (/blockedbyclient/i.test(msg)) return new BadRequestException('That link redirects to a private address.');
  return new BadRequestException(`Could not open ${host}: ${msg.split('\n')[0].slice(0, 160)}`);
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
