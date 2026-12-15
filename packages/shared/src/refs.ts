import type { Content, ImageElement, RefDisplay, ReferenceItem, RefTier, SectionBox, Slide } from './deck';

export const DEFAULT_REF_DISPLAY: RefDisplay = {
  frame: 'auto',
  columns: 0,
  site: true,
  why: true,
  viewer: true,
  live: true,
};

/** A references slide's display options, with defaults filled in. */
export function refDisplay(slide: Pick<Slide, 'layout'>): RefDisplay {
  return { ...DEFAULT_REF_DISPLAY, ...(slide.layout?.refs ?? {}) };
}

/**
 * The live site, scrolled to the section where the browser supports text fragments
 * (`#:~:text=`, Chrome/Edge/Safari): it highlights the first words of the section heading.
 */
export function liveUrl(url: string, anchor?: string): string {
  const words = (anchor ?? '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 8).join(' ');
  if (!url || !words) return url;
  return `${url.replace(/#.*$/, '')}#:~:text=${encodeURIComponent(words)}`;
}

/** The heading of the page block that matches the reference's section box, if any. */
export function sectionAnchor(item: Pick<ReferenceItem, 'sections' | 'sectionBox'>): string | undefined {
  const box = item.sectionBox;
  if (!box) return undefined;
  const hit = (item.sections ?? []).find(
    (s) => Math.abs(s.box.y - box.y) < 24 && Math.abs(s.box.height - box.height) < 24,
  );
  return hit?.heading?.trim() || undefined;
}

/** Extra data a slide keeps per reference so presenting can show the section on the full page. */
export interface RefShot {
  src: string;
  width: number;
  height: number;
}

/**
 * Slide content for a library reference: its section picture becomes the slide image, and the
 * full-page screenshot + section box come along for "See it on the page".
 */
export function refContent(item: ReferenceItem, tier: RefTier, frame: ImageElement['frame'] = 'browser'): Content {
  const fullPage = !item.customImage && item.screenshotUrl && item.pageSize;
  const box: SectionBox | undefined = fullPage ? item.sectionBox : undefined;
  return {
    refId: item.id,
    tier,
    siteType: item.siteType,
    url: item.url,
    addedBy: item.addedBy,
    ...(sectionAnchor(item) && !item.customImage ? { anchor: sectionAnchor(item)! } : {}),
    ...(fullPage
      ? { shot: { src: item.screenshotUrl!, width: item.pageSize!.width, height: item.pageSize!.height } }
      : {}),
    ...(box ? { box: { ...box } } : {}),
    site: { kind: 'text', role: 'label', value: item.siteName },
    section: { kind: 'text', role: 'subtitle', value: item.section || 'Section' },
    why: { kind: 'text', role: 'body', value: item.notes ?? '' },
    image: { kind: 'image', src: item.sectionUrl ?? '', alt: `${item.siteName}: ${item.section}`, frame },
  } as Content;
}
