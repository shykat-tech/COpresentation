import sharp from 'sharp';

/** Widest picture kept (2x of a 1280 slide, sharp on a large screen). */
const MAX_WIDTH = 2560;

/** null = nothing to see in it. Photos become JPEG-like WebP, see-through parts stay see-through. */
export async function pack(png: Buffer, quality = 86): Promise<Buffer | null> {
  const img = sharp(png);
  const { channels, isOpaque } = await img.stats();
  if (channels.length === 4 && channels[3].max < 4) return null;
  const meta = await img.metadata();
  let out = sharp(png);
  if ((meta.width ?? 0) > MAX_WIDTH) out = out.resize({ width: MAX_WIDTH });
  if (isOpaque) out = out.removeAlpha();
  return out.webp({ quality, alphaQuality: 90, effort: 3 }).toBuffer();
}

const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');

/** The one color a picture is made of, or null when there is more to it. */
export async function flatColor(png: Buffer): Promise<string | null> {
  const { channels } = await sharp(png).removeAlpha().stats();
  const [r, g, b] = channels;
  if ([r, g, b].some((c) => c.stdev > 1 || c.max - c.min > 14)) return null;
  return hex(r.mean, g.mean, b.mean);
}

/** The picture's overall color (the page color behind a page picture: it decides whether new texts are light or dark). */
export async function meanColor(img: Buffer): Promise<string> {
  const { channels } = await sharp(img).removeAlpha().stats();
  return hex(channels[0].mean, channels[1].mean, channels[2].mean);
}

/** Layers put on top of each other on a page color. */
export async function stack(size: { width: number; height: number }, color: string, layers: { input: Buffer; left: number; top: number }[]): Promise<Buffer> {
  return sharp({ create: { ...size, channels: 4, background: color } }).composite(layers).png().toBuffer();
}

/**
 * How different two pictures of a page look, 0 = the same: the share of small tiles whose color is clearly off.
 * Small shifts and softer edges don't count.
 */
export async function difference(a: Buffer, b: Buffer): Promise<number> {
  const size = { width: 96, height: 54 };
  const [x, y] = await Promise.all([a, b].map((i) => sharp(i).removeAlpha().resize({ ...size, fit: 'fill', kernel: 'cubic' }).raw().toBuffer()));
  let off = 0;
  for (let i = 0; i < x.length; i += 3) {
    const d = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]));
    if (d > 22) off++;
  }
  return off / (size.width * size.height);
}

const LUM = (hexColor: string) => {
  const n = parseInt(hexColor.slice(1, 7), 16);
  return (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
};
export const isDark = (hexColor: string) => LUM(hexColor) < 128;
