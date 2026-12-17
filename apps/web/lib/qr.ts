import qrcode from 'qrcode-generator';
import type { QrCode } from '@pm-deck/shared';

/** A QR code as an SVG data URL (crisp at any size; the API moves it to Storage on save). */
export function qrDataUrl({ url, fg = '#111114', bg = '#ffffff' }: QrCode): string {
  // UTF-8 bytes as a byte string (the library takes each char code as one byte), so any link scans.
  const bytes = String.fromCharCode(...new TextEncoder().encode(url || ' '));
  const qr = qrcode(0, 'M');
  qr.addData(bytes, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  const pad = 2;
  const size = n + pad * 2;
  let d = '';
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + pad} ${r + pad}h1v1h-1z`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">` +
    (bg && bg !== 'transparent' ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : '') +
    `<path d="${d}" fill="${fg}"/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}
