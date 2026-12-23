/**
 * The Doreen proposal's pages that were flat pictures: where each text sits, in which font. `rebuildFlat` fits size,
 * spacing and place to the picture's own letters, then cleans those letters out of the picture, and cuts the cards
 * out so they can be moved.
 */
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const W = 1920;
const H = 1080;

/** t(role, font, weight, [x, y, w, h] of its first line in the picture, lines, style) */
const t = (role, font, weight, at, value, style = {}) => ({ role, font, weight, at, value, style });
const card = (x, y, w, h) => ({ x, y, w, h });
const GREY = '#8f9094';

const speedCard = (x, big, label, line) => [
  t('title', 'outfit', 200, [x + 12, 692, 380, 90], big, { color: '#f2f1ee', leading: 1.1 }),
  t('eyebrow', 'outfit', 300, [x + 12, 794, 400, 28], label, { color: '#e6e5e1', leading: 1.4 }),
  t('body', 'dm-sans', 400, [x + 12, 898, 500, 36], line, { color: GREY, leading: 1.4 }),
];
const ownCard = (x, label, title, line, y = 0) => [
  t('eyebrow', 'outfit', 300, [x + 20, 680, 300, 28], label, { color: '#e6e5e1', leading: 1.4 }),
  t('subtitle', 'outfit', 300, [x + 20, 718, 420, 44], title, { color: '#f2f1ee', leading: 1.29 }),
  t('body', 'dm-sans', 400, [x + 20, 900 + y, 500, 34], line, { color: GREY, leading: 1.4 }),
];

export const FLAT_PAGES = {
  cofactors: {
    picture: 'bcae',
    over: 48,
    mark: [120, 120, 110, 60],
    texts: [
      t('title', 'outfit', 100, [120, 430, 290, 125], 'THE', { color: '#8d8e93', leading: 1.1 }),
      t('title', 'outfit', 100, [120, 585, 1220, 170], 'CO-FACTORS', { color: '#ffffff', gradient: true, leading: 1.1 }),
      t('body', 'dm-sans', 400, [700, 795, 660, 36], 'Four COmmitments behind every site we build', { color: '#a6a7ac', leading: 1.4, bold: 'CO' }),
    ],
  },
  speed: {
    picture: 'cd3a',
    cards: [card(130, 666, 540, 298), card(688, 666, 542, 298), card(1248, 666, 544, 298)],
    texts: [
      t('eyebrow', 'dm-sans', 400, [120, 105, 260, 34], 'PERFORMANCE', { color: '#b9babd', leading: 1.4 }),
      t('title', 'outfit', 100, [120, 215, 560, 195], 'Speed', { color: '#ffffff', gradient: true, leading: 1.1 }),
      t('body', 'dm-sans', 400, [120, 450, 380, 34], 'Every second of load time\ncosts you customers.', { color: '#d4d4d6', leading: 1.5 }),
      ...speedCard(138, '3s', 'OR LESS', 'Full page load across every site we ship.'),
      ...speedCard(696, '1.7x', 'FASTER', 'Than average websites when it comes to mobile.'),
      ...speedCard(1256, '25%', 'TOP PERFORMERS', 'On global speed benchmarks, not our own.'),
    ],
  },
  mobile: {
    picture: '13d6',
    cards: [card(130, 268, 560, 706)],
    texts: [
      t('eyebrow', 'dm-sans', 400, [120, 105, 300, 34], 'ENGINEERING', { color: '#77797e', leading: 1.4 }),
      t('eyebrow', 'outfit', 400, [160, 305, 300, 34], 'MOBILE SHARE', { color: '#f2f1ee', leading: 1.4 }),
      t('title', 'outfit', 100, [160, 490, 380, 155], '66%', { color: '#f2f1ee', leading: 1.1 }),
      t('eyebrow', 'outfit', 300, [160, 690, 460, 30], 'OF YOUR VISITORS WILL ARRIVE ON A PHONE', { color: '#c9c9cb', leading: 1.4 }),
      t('body', 'dm-sans', 400, [160, 868, 480, 32], 'So the phone is the first canvas, not the last\ncompromise.', { color: GREY, leading: 1.4 }),
      t('title', 'outfit', 100, [860, 315, 960, 175], 'Mobile First', { color: '#ffffff', gradient: true, leading: 1.1 }),
      t('body', 'dm-sans', 400, [855, 552, 380, 32], 'Designed for the phone first,\nthen scaled up, never shrunk down.', { color: '#d4d4d6', leading: 1.5 }),
      t('body', 'dm-sans', 500, [855, 826, 45, 30], '01', { color: '#f2f1ee', leading: 1.4 }),
      t('body', 'dm-sans', 400, [908, 822, 700, 36], 'The phone is where the design starts, not where it gets adapted to.', { color: GREY, leading: 1.4 }),
      t('body', 'dm-sans', 500, [855, 889, 45, 30], '02', { color: '#f2f1ee', leading: 1.4 }),
      t('body', 'dm-sans', 400, [912, 885, 740, 36], 'One experience across every device, no stripped-back mobile version.', { color: GREY, leading: 1.4 }),
      t('body', 'dm-sans', 500, [855, 952, 45, 30], '03', { color: '#f2f1ee', leading: 1.4 }),
      t('body', 'dm-sans', 400, [912, 948, 600, 36], 'Tuned for 3G, so a weak signal never costs you a sale.', { color: GREY, leading: 1.4 }),
    ],
  },
  ownership: {
    picture: '1378',
    cards: [card(130, 644, 540, 356), card(690, 644, 540, 356), card(1250, 644, 540, 356)],
    texts: [
      t('eyebrow', 'dm-sans', 400, [120, 105, 260, 34], 'CONTROL', { color: '#8c8d91', leading: 1.4 }),
      t('title', 'outfit', 100, [120, 215, 900, 195], 'Ownership', { color: '#ffffff', gradient: true, leading: 1.1 }),
      t('body', 'dm-sans', 400, [120, 446, 560, 38], 'You’ll never wait on us to change a word.', { color: '#d4d4d6', leading: 1.5 }),
      ...ownCard(140, 'CONTENT', 'Change Text\n& Images', 'Edit anything on the page from a CMS built for\npeople, not developers.'),
      ...ownCard(700, 'ACCESS', 'Anyone On Your\nTeam Can Run It', 'No technical training needed to manage the\nsite day to day.'),
      ...ownCard(1260, 'GROWTH', 'Add Pages\nAs You Grow', 'New pages, posts and sections, whenever the\nbusiness needs them.', 4),
    ],
  },
  closing: {
    picture: 'd7f4',
    over: 80,
    mark: [735, 400, 450, 235],
    texts: [
      t('body', 'outfit', 300, [870, 700, 180, 46], 'COdesign', { color: '#f2f1ee', leading: 1.4, align: 'center' }),
      t('body', 'outfit', 700, [760, 758, 400, 42], 'We Design For Impact.', { color: '#ffffff', leading: 1.4, align: 'center' }),
    ],
  },
};

const FILES = { outfit: '@fontsource-variable/outfit', 'dm-sans': '@fontsource-variable/dm-sans' };
const fontData = (id) => {
  const pkg = dirname(require.resolve(`${FILES[id]}/package.json`));
  return readFileSync(join(pkg, 'files', `${id}-latin-wght-normal.woff2`)).toString('base64');
};
const r3 = (n) => Math.round(n * 1000) / 1000;

export async function rebuildFlat(page, id, buffer, dir) {
  const spec = FLAT_PAGES[id];
  const { data, info } = await sharp(buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = Float32Array.from(data);
  const C = info.channels;
  const lum = (x, y) => { const o = (y * W + x) * C; return px[o] * 0.3 + px[o + 1] * 0.6 + px[o + 2] * 0.1; };

  /** Where the letters are: clearly brighter than the darkest nearby page. */
  const inkOf = ([x0, y0, w, h], over = spec.over ?? 26, floor = 0.35) => {
    const mask = new Uint8Array(w * h);
    const vals = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) vals.push(lum(x0 + x, y0 + y));
    // The page behind it, per column band (backgrounds are soft gradients).
    const band = 40;
    const base = [];
    for (let b = 0; b <= Math.floor(w / band); b++) {
      const col = [];
      for (let y = 0; y < h; y++) for (let x = b * band; x < Math.min(w, (b + 1) * band); x++) col.push(vals[y * w + x]);
      col.sort((a, c) => a - c);
      base.push(col[Math.floor(col.length * floor)] ?? 0);
    }
    let box = null;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (vals[y * w + x] > base[Math.floor(x / band)] + over) {
          mask[y * w + x] = 1;
        }
    // The text's ink box: rows / columns with more than stray grain.
    const cols = new Int32Array(w);
    const rows = new Int32Array(h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) (cols[x]++, rows[y]++);
    const first = (a, min) => a.findIndex((n) => n >= min);
    const last = (a, min) => a.length - 1 - [...a].reverse().findIndex((n) => n >= min);
    box = { x0: x0 + first(cols, 2), x1: x0 + last(cols, 2) + 1, y0: y0 + first(rows, 2), y1: y0 + last(rows, 2) + 1 };
    return { mask, box };
  };

  // Fit every text to the picture's letters.
  const fits = await page.evaluate(
    async ({ fonts, texts }) => {
      for (const [id, data] of Object.entries(fonts)) {
        const f = new FontFace(`fit-${id}`, `url(data:font/woff2;base64,${data})`, { weight: '100 900' });
        await f.load();
        document.fonts.add(f);
      }
      const g = document.createElement('canvas').getContext('2d');
      return texts.map(({ font, weight, line, box }) => {
        const w = box.x1 - box.x0;
        const h = box.y1 - box.y0;
        g.font = `${weight} 100px "fit-${font}"`;
        g.letterSpacing = '0px';
        const m = g.measureText(line);
        // Size from the letters' height, spacing from their width.
        const size = (h / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)) * 100;
        const natural = ((m.actualBoundingBoxLeft + m.actualBoundingBoxRight) * size) / 100;
        const gaps = [...line].length - 1;
        return {
          size,
          tracking: gaps > 0 ? (w - natural) / gaps / size : 0,
          // From the line box's top-left to the ink's.
          left: (m.actualBoundingBoxLeft * size) / 100,
          ascent: (m.actualBoundingBoxAscent * size) / 100,
          fontAscent: (m.fontBoundingBoxAscent * size) / 100,
          fontDescent: (m.fontBoundingBoxDescent * size) / 100,
        };
      });
    },
    {
      fonts: Object.fromEntries(Object.keys(FILES).map((k) => [k, fontData(k)])),
      texts: spec.texts.map((x) => ({ font: x.font, weight: x.weight, line: x.value.split('\n')[0], box: inkOf(x.at).box })),
    },
  );

  const texts = spec.texts.map((x, i) => {
    const f = fits[i];
    const { box } = inkOf(x.at);
    const { bold, leading, ...style } = x.style;
    const lines = x.value.split('\n').length;
    const lineH = f.size * leading;
    const baseline = box.y0 + f.ascent;
    // The line box centers the font's own height; its baseline sits `fontAscent` below that.
    const top = baseline - f.fontAscent - (lineH - f.fontAscent - f.fontDescent) / 2;
    const left = box.x0 + f.left;
    const widest = box.x1 - box.x0;
    const inCard = (spec.cards ?? []).find((c) => left >= c.x && left < c.x + c.w && top >= c.y - 5 && top < c.y + c.h);
    const room = inCard ? inCard.x + inCard.w - left - 14 : W - left - 100;
    const w = style.align === 'center' ? widest + 120 : Math.min(room, x.role === 'title' && !inCard ? widest * 1.3 : Math.max(widest * (lines > 1 ? 1.5 : 1.08) + 30, inCard ? room : 0));
    return {
      kind: 'text',
      role: x.role,
      value: x.value,
      ...(bold ? { rich: x.value.replace(bold, `<span style="color:#ffffff"><b>${bold}</b></span>`).replace(/\n/g, '<br>') } : {}),
      style: { size: r3((f.size / W) * 100), weight: x.weight, font: x.font, leading, ...(Math.abs(f.tracking) > 0.004 ? { tracking: r3(f.tracking) } : {}), ...style },
      box: { x: r3(((style.align === 'center' ? left - 60 : left) / W) * 100), y: r3((top / H) * 100), w: r3((w / W) * 100) },
      _ink: { ...box, lines, lineH },
    };
  });

  // ---- clean the letters out of the picture ----
  const hole = new Uint8Array(W * H);
  const cover = ([x0, y0, w, h], grow, over, floor) => {
    const { mask } = inkOf([x0, y0, w, h], over, floor);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (mask[y * w + x])
          for (let dy = -grow; dy <= grow; dy++)
            for (let dx = -grow; dx <= grow; dx++) {
              const [X, Y] = [x0 + x + dx, y0 + y + dy];
              if (X >= 0 && Y >= 0 && X < W && Y < H) hole[Y * W + X] = 1;
            }
  };
  /** Fill the hole by letting the surroundings flow in, then give it the picture's own grain. */
  const fill = (rounds) => {
    const idx = [];
    for (let i = 0; i < W * H; i++) if (hole[i]) idx.push(i);
    if (!idx.length) return;
    // Start from the nearest clean pixels left and right.
    for (const i of idx) {
      const y = Math.floor(i / W);
      const x = i % W;
      let l = x, r = x;
      while (l > 0 && hole[y * W + l]) l--;
      while (r < W - 1 && hole[y * W + r]) r++;
      const k = r === l ? 0 : (x - l) / (r - l);
      for (let c = 0; c < 3; c++) px[i * C + c] = px[(y * W + l) * C + c] * (1 - k) + px[(y * W + r) * C + c] * k;
    }
    for (let n = 0; n < rounds; n++)
      for (const i of idx)
        for (let c = 0; c < 3; c++) {
          const o = i * C + c;
          const [a, b, d, e] = [i % W ? px[o - C] : px[o], i % W < W - 1 ? px[o + C] : px[o], i >= W ? px[o - W * C] : px[o], i < W * (H - 1) ? px[o + W * C] : px[o]];
          px[o] += ((a + b + d + e) / 4 - px[o]) * 1.7;
        }
    // Grain: the difference between a clean pixel nearby and its neighbours.
    for (const i of idx) {
      const y = Math.floor(i / W);
      for (let tries = 0; tries < 12; tries++) {
        const X = Math.min(W - 3, Math.max(2, (i % W) + Math.round((Math.random() - 0.5) * 160)));
        const Y = Math.min(H - 3, Math.max(2, y + Math.round((Math.random() - 0.5) * 60)));
        const j = Y * W + X;
        if (hole[j] || hole[j - 2] || hole[j + 2]) continue;
        for (let c = 0; c < 3; c++) px[i * C + c] += data[j * C + c] - (data[(j - 2) * C + c] + data[(j + 2) * C + c] + data[(j - 2 * W) * C + c] + data[(j + 2 * W) * C + c]) / 4;
        break;
      }
    }
    hole.fill(0);
  };
  texts.forEach((e, i) => {
    const [x, y, w] = spec.texts[i].at;
    const { lines, lineH, x0, x1, y0, y1 } = e._ink;
    const big = y1 - y0 > 60;
    cover([Math.max(0, Math.min(x, x0 - 14)), Math.max(0, y0 - 10), Math.round(Math.min(W - x, Math.max(w, (x1 - x0) * (lines > 1 ? 1.5 : 1) + 40))), Math.round(y1 - y0 + 20 + (lines - 1) * lineH)], big ? 5 : 4, big ? 9 : 10);
    delete e._ink;
  });
  let markBox;
  if (spec.mark) {
    markBox = inkOf(spec.mark, 90, 0.04).box;
    cover(spec.mark, 10, 40, 0.04);
  }
  fill(260);

  const encode = (raw) => sharp(raw, { raw: { width: W, height: H, channels: C } });
  const bytes = () => Buffer.from(Uint8ClampedArray.from(px, Math.round));
  const elements = [];
  if (spec.cards) {
    // Each card with its soft shadow as its own picture, faded out at the edge, over a page without it.
    const M = 26;
    const withCards = bytes();
    for (const [i, c] of spec.cards.entries()) {
      const a = { left: c.x - M, top: c.y - M, width: Math.min(W - c.x + M, c.w + 2 * M), height: Math.min(H - c.y + M, c.h + 2 * M) };
      const gapL = i && c.x - (spec.cards[i - 1].x + spec.cards[i - 1].w) < 2 * M ? (c.x - spec.cards[i - 1].x - spec.cards[i - 1].w) / 2 : M;
      const next = spec.cards[i + 1];
      const gapR = next && next.x - (c.x + c.w) < 2 * M ? (next.x - c.x - c.w) / 2 : M;
      const alpha = Buffer.alloc(a.width * a.height);
      for (let y = 0; y < a.height; y++)
        for (let x = 0; x < a.width; x++) {
          const d = (v, room) => (v >= 0 ? 1 : Math.max(0, 1 + v / Math.max(1, room)));
          alpha[y * a.width + x] = Math.round(255 * Math.min(d(x - M, gapL), d(M + c.w - 1 - x, gapR), d(y - M, M), d(M + c.h - 1 - y, M)));
        }
      const name = `${id}-card-${i + 1}.webp`;
      const rgb = await encode(withCards).extract(a).raw().toBuffer();
      await sharp(rgb, { raw: { width: a.width, height: a.height, channels: C } }).joinChannel(alpha, { raw: { width: a.width, height: a.height, channels: 1 } }).webp({ quality: 88, alphaQuality: 90 }).toFile(join(dir, name));
      elements.push({ kind: 'image', card: true, src: `/templates/graphite/${name}`, alt: '', frame: 'none', box: { x: r3((a.left / W) * 100), y: r3((a.top / H) * 100), w: r3((a.width / W) * 100), h: r3((a.height / H) * 100) } });
    }
    // The page under the cards: a smooth blend of what is around them all.
    const s = 8;
    const [x0, y0] = [Math.min(...spec.cards.map((c) => c.x)) - 60, spec.cards[0].y - 60];
    const [x1, y1] = [Math.max(...spec.cards.map((c) => c.x + c.w)) + 60, Math.min(H - 8, spec.cards[0].y + spec.cards[0].h + 60)];
    const [cw, ch] = [Math.ceil((x1 - x0) / s) + 1, Math.ceil((y1 - y0) / s) + 1];
    const grid = [0, 1, 2].map(() => new Float32Array(cw * ch));
    const avg = (X, Y, c) => {
      let sum = 0, n = 0;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const [a, b] = [X + dx, Y + dy]; if (a >= 0 && b >= 0 && a < W && b < H) { sum += px[(b * W + a) * C + c]; n++; } }
      return sum / n;
    };
    for (let c = 0; c < 3; c++) {
      const G = grid[c];
      for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) if (!i || !j || i === cw - 1 || j === ch - 1) G[j * cw + i] = avg(Math.min(W - 1, Math.max(0, x0 + i * s)), Math.min(H - 1, y0 + j * s), c);
      for (let j = 1; j < ch - 1; j++) for (let i = 1; i < cw - 1; i++) { const k = i / (cw - 1), m = j / (ch - 1); G[j * cw + i] = (G[j * cw] * (1 - k) + G[j * cw + cw - 1] * k + G[i] * (1 - m) + G[(ch - 1) * cw + i] * m) / 2; }
      for (let n = 0; n < 800; n++) for (let j = 1; j < ch - 1; j++) for (let i = 1; i < cw - 1; i++) { const o = j * cw + i; G[o] += ((G[o - 1] + G[o + 1] + G[o - cw] + G[o + cw]) / 4 - G[o]) * 1.8; }
    }
    for (let y = Math.max(0, y0); y < y1; y++)
      for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
        const [u, v] = [(x - x0) / s, (y - y0) / s];
        const [i, j] = [Math.min(cw - 2, Math.floor(u)), Math.min(ch - 2, Math.floor(v))];
        const [fu, fv] = [u - i, v - j];
        const edge = Math.min(1, (x - x0) / 24, (x1 - x) / 24, (y - y0) / 24, (y1 - y) / 24);
        const noise = (Math.random() + Math.random() - 1) * 1.6;
        for (let c = 0; c < 3; c++) {
          const G = grid[c];
          const val = (G[j * cw + i] * (1 - fu) + G[j * cw + i + 1] * fu) * (1 - fv) + (G[(j + 1) * cw + i] * (1 - fu) + G[(j + 1) * cw + i + 1] * fu) * fv;
          const o = (y * W + x) * C + c;
          px[o] = px[o] * (1 - edge) + (val + noise) * edge;
        }
      }
  }
  await encode(bytes()).webp({ quality: 90 }).toFile(join(dir, `${id}.webp`));
  if (markBox) elements.push({ kind: 'image', src: '/templates/graphite/mark.svg', alt: 'COdesign', frame: 'none', box: { x: r3((markBox.x0 / W) * 100), y: r3((markBox.y0 / H) * 100), w: r3(((markBox.x1 - markBox.x0) / W) * 100) } });
  return { bg: { src: `/templates/graphite/${id}.webp` }, elements: [...elements, ...texts] };
}
