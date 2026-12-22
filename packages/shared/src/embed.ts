/** What a pasted link becomes on a slide (Insert → Video / embed). */
import type { EmbedElement } from './deck';
import { sceneOf } from './mockups';

export type EmbedProvider = 'youtube' | 'vimeo' | 'loom' | 'figma' | 'video' | 'web' | 'site';

export interface EmbedInfo {
  provider: EmbedProvider;
  /** iframe address (or the video file for 'video'). */
  src: string;
  /** A still picture for the editor, when the provider has one at a known address. */
  thumb?: string;
  label: string;
}

const LABEL: Record<EmbedProvider, string> = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  loom: 'Loom',
  figma: 'Figma',
  video: 'Video',
  web: 'Web page',
  site: 'HTML design',
};

/** Reads a link; null when it isn't an http(s) address. Autoplay is muted (browsers only allow that). */
export function embedInfo(
  url: string,
  opts: { autoplay?: boolean; loop?: boolean; /** Figma prototypes without Figma's own toolbar (in a device). */ bare?: boolean } = {},
): EmbedInfo | null {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
  const out = (provider: EmbedProvider, src: string, thumb?: string): EmbedInfo => ({
    provider,
    src,
    thumb,
    label: LABEL[provider],
  });

  // YouTube: watch?v=, youtu.be/, /shorts/, /embed/, /live/
  let yt: string | null = null;
  if (host === 'youtu.be') yt = u.pathname.slice(1).split('/')[0];
  else if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com'))
    yt = u.searchParams.get('v') ?? u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/)?.[1] ?? null;
  if (yt && /^[\w-]{6,20}$/.test(yt)) {
    const q = new URLSearchParams({ rel: '0', modestbranding: '1', playsinline: '1' });
    if (opts.autoplay) (q.set('autoplay', '1'), q.set('mute', '1'));
    if (opts.loop) (q.set('loop', '1'), q.set('playlist', yt));
    const t = u.searchParams.get('t') ?? u.searchParams.get('start');
    if (t && /^\d+s?$/.test(t)) q.set('start', t.replace('s', ''));
    return out('youtube', `https://www.youtube-nocookie.com/embed/${yt}?${q}`, `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`);
  }

  // Vimeo: vimeo.com/123, player.vimeo.com/video/123
  const vm = host.endsWith('vimeo.com') ? u.pathname.match(/(?:\/video)?\/(\d{5,})/)?.[1] : null;
  if (vm) {
    const q = new URLSearchParams({ dnt: '1', title: '0', byline: '0' });
    if (opts.autoplay) (q.set('autoplay', '1'), q.set('muted', '1'));
    if (opts.loop) q.set('loop', '1');
    return out('vimeo', `https://player.vimeo.com/video/${vm}?${q}`);
  }

  // Loom: loom.com/share/<id>
  const lm = host.endsWith('loom.com') ? u.pathname.match(/\/(?:share|embed)\/([\da-f]{16,})/)?.[1] : null;
  if (lm) {
    const q = new URLSearchParams({ hide_owner: 'true', hide_share: 'true', hide_title: 'true' });
    if (opts.autoplay) (q.set('autoplay', '1'), q.set('muted', '1'));
    return out('loom', `https://www.loom.com/embed/${lm}?${q}`);
  }

  // Figma files, designs and prototypes
  if (host.endsWith('figma.com') && /^\/(file|design|proto|board|slides)\//.test(u.pathname)) {
    if (opts.bare && u.pathname.startsWith('/proto/')) {
      if (!u.searchParams.has('hide-ui')) u.searchParams.set('hide-ui', '1');
      if (!u.searchParams.has('scaling')) u.searchParams.set('scaling', 'scale-down-width');
    }
    return out('figma', `https://www.figma.com/embed?embed_host=copresentation&url=${encodeURIComponent(u.href)}`);
  }

  // A video file
  if (/\.(mp4|webm|mov|m4v|ogv)$/i.test(u.pathname)) return out('video', u.href);

  // Any other page (some sites refuse to be shown inside another page)
  return out('web', u.href);
}

// ---------- pages and prototypes ----------

/** Pages, Figma and uploaded designs: shown in a device, as a picture until the audience tries them. */
export const isPage = (provider: EmbedProvider | undefined): boolean =>
  provider === 'figma' || provider === 'web' || provider === 'site';

/** A page element (shown as a page, not a video): an upload, a page / Figma link, or one in a device waiting for its page. */
export const isPageElement = (el: EmbedElement): boolean =>
  !!el.site || (!!el.frame && el.frame !== 'none') || isPage(embedInfo(el.url)?.provider);

/** Where an uploaded design's files are served (the API's base, e.g. https://…/api). */
export const siteSrc = (apiBase: string, site: NonNullable<EmbedElement['site']>): string =>
  `${apiBase.replace(/\/$/, '')}/sites/${encodeURIComponent(site.id)}/${site.entry.split('/').map(encodeURIComponent).join('/')}`;

/** What an embed element shows: its uploaded design (served from `apiBase`) or its link. */
export function embedOf(el: EmbedElement, apiBase: string): EmbedInfo | null {
  if (el.site) return { provider: 'site', src: siteSrc(apiBase, el.site), label: LABEL.site };
  return embedInfo(el.url, { autoplay: el.autoplay, loop: el.loop, bare: !!el.frame && el.frame !== 'none' });
}

/** Page width per device, px: a page is laid out this wide and scaled into its screen. */
const VIEWPORT: Record<string, number> = { phone: 390, watch: 198, tablet: 820, laptop: 1440, desktop: 1440, browser: 1440, other: 1440, none: 1440 };

/**
 * The width a page is laid out at in this element's device, px; null = the screen's own size (Figma scales
 * its prototypes to fit by itself).
 */
export function pageViewport(el: EmbedElement, provider: EmbedProvider | undefined): number | null {
  if (el.viewport) return el.viewport;
  if (provider === 'figma') return null;
  const frame = el.frame ?? 'none';
  const scene = sceneOf(frame, el.mockup);
  return VIEWPORT[scene ? scene.device : frame] ?? 1440;
}
