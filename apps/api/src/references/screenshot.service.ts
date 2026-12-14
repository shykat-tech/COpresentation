import { BadRequestException, Injectable, Logger, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { promises as dns } from 'dns';
import { isIP } from 'net';
import type { Browser } from 'playwright';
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

  capture(rawUrl: string): Promise<Capture> {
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
        await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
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
      } finally {
        await context.close().catch(() => undefined);
      }
    });
  }
}
