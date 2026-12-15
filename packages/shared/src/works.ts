/**
 * Works library: COdesign's past projects. A PM switches a work on in a deck and it
 * becomes slides: one cover (block caseStudy) and one slide per gallery (block caseGallery).
 * The slides are copies, so editing a slide never changes the library.
 */
import type { Content, ImageElement, Slide, TextElement } from './deck';
import { DEFAULT_SCENE } from './deck';

/** Cover templates. split: devices on the brand color; bleed: image fills the right side;
 * full: image behind everything; centered: title on top, image below;
 * image: only the image, full slide (for covers whose picture already carries the title). */
export const WORK_COVER_LAYOUTS = ['split', 'bleed', 'full', 'centered', 'image'] as const;
export type WorkCoverLayout = (typeof WORK_COVER_LAYOUTS)[number];

/** Gallery templates and how many images each one shows. */
export const GALLERY_SLOTS = {
  'feature-left': 3,
  'feature-right': 3,
  duo: 2,
  trio: 3,
  grid: 4,
  single: 1,
} as const;
export type GalleryLayout = keyof typeof GALLERY_SLOTS;
export const GALLERY_LAYOUTS = Object.keys(GALLERY_SLOTS) as GalleryLayout[];

export interface WorkGallery {
  id: string;
  layout: GalleryLayout;
  images: string[];
}

export interface WorkItem {
  id: string;
  /** Project name, e.g. "Bata Lighthouse". */
  name: string;
  /** Who it was for, shown as "by …", e.g. "Bata Global". */
  client: string;
  /** What COdesign did, one per line on the cover. */
  services: string[];
  industry: string;
  year: string;
  url: string;
  /** Cover background color (the project's brand color). */
  color: string;
  cover: string;
  coverLayout: WorkCoverLayout;
  galleries: WorkGallery[];
  addedBy: string;
  /** Signed-in person (profiles.id); set by the API, absent for older entries and local mode. */
  addedById?: string;
  createdAt: string;
  updatedAt: string;
}

export type WorkInput = Partial<
  Pick<
    WorkItem,
    'name' | 'client' | 'services' | 'industry' | 'year' | 'url' | 'color' | 'cover' | 'coverLayout' | 'galleries'
  >
>;

const text = (role: TextElement['role'], value: string): TextElement => ({ kind: 'text', role, value });
const image = (src: string, alt: string): ImageElement => ({ kind: 'image', src, alt, frame: 'none' });

/** Slides for one work: a cover, then one slide per gallery that has images. */
export function workSlides(work: WorkItem): Slide[] {
  const tag = `${work.id.slice(0, 8)}-${Math.random().toString(36).slice(2, 6)}`;
  const base = {
    service: 'core' as const,
    workId: work.id,
    style: 'regular' as const,
    accent: 'neutral' as const,
    scene: { ...DEFAULT_SCENE },
  };
  const cover: Slide = {
    ...base,
    id: `w-${tag}`,
    block: 'caseStudy',
    label: `Case · ${work.name}`,
    surface: 'custom',
    surfaceColor: work.color,
    layout: { variant: work.coverLayout },
    content: {
      accent: work.color,
      name: text('title', work.name),
      by: text('subtitle', work.client ? `by ${work.client}` : ''),
      tags: work.services.filter(Boolean).map((s) => text('label', s)),
      image: image(work.cover, `${work.name}, ${work.client}`),
    } as Content,
  };
  const galleries = work.galleries
    .filter((g) => g.images.some(Boolean))
    .map((g, i): Slide => ({
      ...base,
      id: `w-${tag}-g${i + 1}`,
      block: 'caseGallery',
      label: `Case · ${work.name} · ${i + 2}`,
      surface: 'dark',
      layout: { variant: g.layout },
      content: {
        images: g.images.filter(Boolean).map((src, j) => image(src, `${work.name} screen ${j + 1}`)),
      },
    }));
  return [cover, ...galleries];
}

/** Where switched-on works go: after the last case study, else after awards, else before the first divider. */
export function workInsertIndex(slides: Slide[]): number {
  const lastCase = slides
    .map((s) => s.block)
    .reduce((at, b, i) => (b === 'caseStudy' || b === 'caseGallery' ? i : at), -1);
  if (lastCase >= 0) return lastCase + 1;
  const awards = slides.findIndex((s) => s.block === 'awards');
  if (awards >= 0) return awards + 1;
  const divider = slides.findIndex((s) => s.block === 'divider');
  return divider >= 0 ? divider : slides.length;
}
