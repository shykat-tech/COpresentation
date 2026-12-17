import type { MockupLook } from './deck';

/**
 * Photo device scenes: real photos with the screen cut out (transparent), used as picture frames
 * (`ImageElement.frame = 'scene:<id>'`). The slide's picture is warped onto the screen quad behind the photo.
 * Files live in apps/web/public/mockups; the client export inlines the ones a deck uses.
 */
export type MockupDevice = 'phone' | 'tablet' | 'laptop' | 'desktop' | 'watch' | 'other';

export const MOCKUP_DEVICES: { value: MockupDevice; label: string }[] = [
  { value: 'phone', label: 'Phone' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'laptop', label: 'Laptop' },
  { value: 'desktop', label: 'Desktop' },
  { value: 'watch', label: 'Watch' },
  { value: 'other', label: 'Other' },
];

export interface DeviceScene {
  id: string;
  label: string;
  device: MockupDevice;
  /** Served path of the photo (WebP with a transparent screen). */
  src: string;
  /** Photo size in px (sets the frame's aspect ratio). */
  w: number;
  h: number;
  /** Screen corners as fractions of the photo: top-left, top-right, bottom-right, bottom-left (of the screen). */
  quad: [number, number][];
  /** Screen width / height (the picture is laid out at this ratio before it is warped). */
  screen: number;
  /**
   * More screens in the same photo (a laptop and a phone side by side), each showing its own picture
   * (`ImageElement.screens`). The first screen is `quad` / `screen` / `device` above.
   */
  more?: SceneScreen[];
}

/** One more screen of a photo mockup. */
export interface SceneScreen {
  quad: [number, number][];
  screen: number;
  device: MockupDevice;
}

/** At most this many screens in one mockup. */
export const MAX_SCENE_SCREENS = 6;

/** Every screen of a mockup, the first one included. */
export const sceneScreens = (s: DeviceScene): SceneScreen[] => [
  { quad: s.quad, screen: s.screen, device: s.device },
  ...(s.more ?? []),
];

const PHONE = 1179 / 2556; // iPhone 15 Pro screen
const MACBOOK = 3024 / 1964; // MacBook Pro 14" screen

export const DEVICE_SCENES: DeviceScene[] = [
  {
    id: 'phone-couch',
    label: 'Phone · leather couch',
    device: 'phone',
    src: '/mockups/phone-couch.webp',
    w: 1800,
    h: 2400,
    quad: [
      [0.1975, 0.3231],
      [0.5049, 0.2256],
      [0.8638, 0.6645],
      [0.5353, 0.7742],
    ],
    screen: PHONE,
  },
  {
    id: 'phone-metal',
    label: 'Phone · liquid metal',
    device: 'phone',
    src: '/mockups/phone-metal.webp',
    w: 2400,
    h: 1600,
    quad: [
      [0.4402, 0.247],
      [0.5788, 0.2512],
      [0.6187, 0.7379],
      [0.4766, 0.7552],
    ],
    screen: PHONE,
  },
  {
    id: 'laptop-plinth',
    label: 'Laptop · sunlit plinth',
    device: 'laptop',
    src: '/mockups/laptop-plinth.webp',
    w: 2400,
    h: 1603,
    quad: [
      [0.3225, 0.3244],
      [0.6667, 0.3244],
      [0.6667, 0.6475],
      [0.3225, 0.6475],
    ],
    // Straight on: the cut-out's own ratio.
    screen: (0.3442 * 2400) / (0.3231 * 1603),
  },
  {
    id: 'laptop-chair-1',
    label: 'Laptop · chair, right',
    device: 'laptop',
    src: '/mockups/laptop-chair-1.webp',
    w: 1600,
    h: 1200,
    quad: [
      [0.4728, 0.2098],
      [0.8782, 0.2578],
      [0.85, 0.6285],
      [0.4446, 0.5676],
    ],
    screen: MACBOOK,
  },
  {
    id: 'laptop-chair-2',
    label: 'Laptop · chair, left',
    device: 'laptop',
    src: '/mockups/laptop-chair-2.webp',
    w: 1600,
    h: 1200,
    quad: [
      [0.2046, 0.2925],
      [0.5388, 0.2178],
      [0.5982, 0.5718],
      [0.2667, 0.664],
    ],
    screen: MACBOOK,
  },
  {
    id: 'laptop-chair-3',
    label: 'Laptop · chair, from above',
    device: 'laptop',
    src: '/mockups/laptop-chair-3.webp',
    w: 1600,
    h: 1200,
    quad: [
      [0.427, 0.1209],
      [0.8163, 0.3406],
      [0.7523, 0.6883],
      [0.3765, 0.4652],
    ],
    screen: MACBOOK,
  },
];

/**
 * The photo scene a frame value points at: a built-in one, else the picture's own copy of a library mockup
 * (`ImageElement.mockup`) when its id matches.
 */
export const sceneOf = (frame: string | undefined, own?: DeviceScene): DeviceScene | undefined => {
  if (!frame?.startsWith('scene:')) return undefined;
  return DEVICE_SCENES.find((s) => `scene:${s.id}` === frame) ?? (own && `scene:${own.id}` === frame ? own : undefined);
};

// ---------- How a mockup sits on the slide ----------

const within = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined;

/** A mockup look reduced to valid values; undefined when nothing differs from plain. */
export function cleanMockupLook(look: MockupLook | undefined): MockupLook | undefined {
  if (!look) return undefined;
  const out: MockupLook = {};
  const fade = within(look.fade, 0, 0.5);
  if (fade) out.fade = +fade.toFixed(3);
  if (out.fade && (look.fadeShape === 'edges' || look.fadeShape === 'round')) out.fadeShape = look.fadeShape;
  const ratio = within(look.ratio, 0.3, 4);
  if (ratio) out.ratio = +ratio.toFixed(4);
  const zoom = within(look.zoom, 1, 3);
  if (zoom && zoom > 1.001) out.zoom = +zoom.toFixed(3);
  for (const k of ['x', 'y'] as const) {
    const v = within(look[k], 0, 1);
    if (v !== undefined && Math.abs(v - 0.5) > 0.001) out[k] = +v.toFixed(3);
  }
  const photo = within(look.photo, 0.3, 1.3);
  if (photo && Math.abs(photo - 1) > 0.001) out.photo = +photo.toFixed(3);
  return Object.keys(out).length ? out : undefined;
}

/** Ready-made looks for the mockup picker. */
export const MOCKUP_LOOKS: { id: string; label: string; look: MockupLook }[] = [
  { id: 'plain', label: 'Plain', look: {} },
  { id: 'sides', label: 'Soft sides', look: { fade: 0.2, fadeShape: 'sides' } },
  { id: 'edges', label: 'Soft edges', look: { fade: 0.14, fadeShape: 'edges' } },
  { id: 'vignette', label: 'Vignette', look: { fade: 0.26, fadeShape: 'round', photo: 0.85 } },
  { id: 'spotlight', label: 'Spotlight', look: { fade: 0.3, fadeShape: 'round', photo: 0.6, zoom: 1.15 } },
  { id: 'wide', label: 'Wide blend', look: { ratio: 16 / 9, fade: 0.16, fadeShape: 'edges', photo: 0.85 } },
];

// ---------- Mockup library ----------

/** A mockup in the shared library (table `mockups`): a photo scene plus who added it. */
export interface MockupItem extends DeviceScene {
  addedBy: string;
  addedById?: string;
  createdAt: string;
  updatedAt: string;
}

export type MockupInput = Partial<Pick<MockupItem, 'label' | 'device' | 'src' | 'w' | 'h' | 'quad' | 'screen' | 'more'>>;

/** The scene part of a library item: what a picture carries in `ImageElement.mockup`. */
export const sceneCopy = (m: DeviceScene): DeviceScene => ({
  id: m.id,
  label: m.label,
  device: m.device,
  src: m.src,
  w: m.w,
  h: m.h,
  quad: m.quad.map(([x, y]) => [x, y] as [number, number]),
  screen: m.screen,
  ...(m.more?.length
    ? { more: m.more.map((s) => ({ quad: s.quad.map(([x, y]) => [x, y] as [number, number]), screen: s.screen, device: s.device })) }
    : {}),
});

/** Common screen shapes (width / height of the screen's content). */
export const SCREEN_SHAPES: { device: MockupDevice; label: string; ratio: number }[] = [
  { device: 'phone', label: 'Phone, upright (iPhone)', ratio: PHONE },
  { device: 'phone', label: 'Phone, sideways', ratio: 1 / PHONE },
  { device: 'tablet', label: 'Tablet, upright (iPad)', ratio: 1640 / 2360 },
  { device: 'tablet', label: 'Tablet, sideways', ratio: 2360 / 1640 },
  { device: 'laptop', label: 'Laptop (MacBook)', ratio: MACBOOK },
  { device: 'laptop', label: 'Laptop 16 : 10', ratio: 16 / 10 },
  { device: 'desktop', label: 'Desktop 16 : 9 (iMac, monitor)', ratio: 16 / 9 },
  { device: 'desktop', label: 'Ultrawide 21 : 9', ratio: 21 / 9 },
  { device: 'watch', label: 'Watch', ratio: 396 / 484 },
];

/** The screen ratio the corners themselves suggest (average side lengths, in photo pixels). */
export function quadRatio(quad: [number, number][], w: number, h: number): number {
  const p = quad.map(([x, y]) => [x * w, y * h]);
  const d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const width = (d(p[0], p[1]) + d(p[3], p[2])) / 2;
  const height = (d(p[0], p[3]) + d(p[1], p[2])) / 2;
  return height > 0 ? width / height : 1;
}

/** The preset shape for a device closest to the corners (upright vs sideways), else the corners' own ratio. */
export function defaultScreen(device: MockupDevice, quad: [number, number][], w: number, h: number): number {
  const own = quadRatio(quad, w, h);
  const shapes = SCREEN_SHAPES.filter((s) => s.device === device);
  if (!shapes.length) return own;
  return shapes.reduce((best, s) => (Math.abs(Math.log(s.ratio / own)) < Math.abs(Math.log(best / own)) ? s.ratio : best), shapes[0].ratio);
}
