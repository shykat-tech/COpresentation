/**
 * Photo device scenes: real photos with the screen cut out (transparent), used as picture frames
 * (`ImageElement.frame = 'scene:<id>'`). The slide's picture is warped onto the screen quad behind the photo.
 * Files live in apps/web/public/mockups; the client export inlines the ones a deck uses.
 */
export interface DeviceScene {
  id: string;
  label: string;
  device: 'phone' | 'laptop' | 'tablet';
  /** Served path of the photo (WebP with a transparent screen). */
  src: string;
  /** Photo size in px (sets the frame's aspect ratio). */
  w: number;
  h: number;
  /** Screen corners as fractions of the photo: top-left, top-right, bottom-right, bottom-left (of the screen). */
  quad: [number, number][];
  /** Screen width / height (the picture is laid out at this ratio before it is warped). */
  screen: number;
}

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

export const sceneOf = (frame: string | undefined): DeviceScene | undefined =>
  frame?.startsWith('scene:') ? DEVICE_SCENES.find((s) => `scene:${s.id}` === frame) : undefined;
