import { createRequire } from 'module';
import { promises as fs } from 'fs';
import * as path from 'path';
import { fontById } from '@pm-deck/shared';

/** Typefaces named in files → ours: the same one where we have it, else the closest in width and character. */
const KNOWN: [RegExp, string][] = [
  [/poppins/i, 'poppins'],
  [/inter[\s-]*tight/i, 'inter-tight'],
  [/^['"]?inter\b|\binter(display|var|variable|ui)?$/i, 'inter'],
  [/dm[\s-]*sans/i, 'dm-sans'],
  [/manrope/i, 'manrope'],
  [/jakarta/i, 'plus-jakarta-sans'],
  [/outfit/i, 'outfit'],
  [/sora\b/i, 'sora'],
  [/montserrat/i, 'montserrat'],
  [/space[\s-]*grotesk/i, 'space-grotesk'],
  [/playfair/i, 'playfair-display'],
  [/fraunces/i, 'fraunces'],
  [/\blora\b/i, 'lora'],
  [/instrument[\s-]*serif/i, 'instrument-serif'],
  [/archivo/i, 'archivo'],
  [/syne/i, 'syne'],
  [/unbounded/i, 'unbounded'],
  [/bebas|anton|oswald|league[\s-]*gothic|impact|condensed|compressed/i, 'bebas-neue'],
  [/mono|courier|consolas|menlo|code\b/i, 'jetbrains-mono'],
  [/caveat|script|hand|brush|pacifico|dancing|kalam|comic/i, 'caveat'],
  [/century[\s-]*gothic|futura|avenir|jost|urbanist|lexend|league[\s-]*spartan|josefin|quicksand/i, 'outfit'],
  [/raleway|gotham|proxima|metropolis|red[\s-]*hat/i, 'montserrat'],
  [/bodoni|didot|dm[\s-]*serif|abril|cormorant|cinzel|canela|recoleta/i, 'playfair-display'],
  [/times|georgia|garamond|baskerville|merriweather|cambria|minion|libre|crimson|spectral|source[\s-]*serif|noto[\s-]*serif|serif4|pt[\s-]*serif|palatino|(^|[\s-])serif/i, 'lora'],
  [/general[\s-]*sans|satoshi|geist|nunito|open[\s-]*sans|lato|calibri|segoe|work[\s-]*sans|figtree|mulish|rubik|karla|carlito|myriad|frutiger/i, 'dm-sans'],
];
const FALLBACK = 'inter';

const GENERIC: Record<string, string> = { serif: 'lora', 'ui-serif': 'lora', monospace: 'jetbrains-mono', 'ui-monospace': 'jetbrains-mono', cursive: 'caveat' };

/** Our font for a CSS font list (or a PDF font name); `same` = it is the very same typeface. */
export function ourFont(family: string): { id: string; same: boolean } {
  for (const raw of family.split(',')) {
    const name = raw.replace(/['"]/g, '').trim();
    if (!name || /^(system-ui|-apple-system|blinkmacsystemfont|var\()/i.test(name)) continue;
    if (GENERIC[name.toLowerCase()]) return { id: GENERIC[name.toLowerCase()], same: false };
    if (/^(sans-serif|ui-sans-serif)$/i.test(name)) break;
    const bare = name.replace(/sans[\s-]*serif/i, '');
    const hit = KNOWN.find(([re]) => re.test(bare));
    if (hit) return { id: hit[1], same: (fontById(hit[1])?.label ?? '').replace(/\W/g, '').toLowerCase() === bare.replace(/variable|vf\b|\W/gi, '').toLowerCase() };
  }
  return { id: FALLBACK, same: false };
}

const require_ = createRequire(__filename);
/** The app's own font files (npm packages of the web app, in the shared node_modules). */
const folders = new Map<string, string | null>();
function folder(pkg: string): string | null {
  if (!folders.has(pkg)) {
    let dir: string | null = null;
    try {
      dir = path.dirname(require_.resolve(`${pkg}/package.json`, { paths: [__dirname, process.cwd(), path.resolve(process.cwd(), '../web')] }));
    } catch {
      /* not installed here: texts keep the size they had */
    }
    folders.set(pkg, dir);
  }
  return folders.get(pkg)!;
}

const STATIC: Record<string, string[]> = {
  poppins: ['200.css', '300.css', '400.css', '500.css', '600.css', '400-italic.css'],
  'bebas-neue': ['400.css'],
  'instrument-serif': ['400.css', '400-italic.css'],
};
const ITALIC = new Set(['dm-sans', 'plus-jakarta-sans', 'montserrat', 'playfair-display', 'fraunces', 'lora', 'jetbrains-mono']);
export const pkgOf = (id: string) => (STATIC[id] ? `@fontsource/${id}` : `@fontsource-variable/${id}`);

/** Stylesheets of our fonts, served to the measuring page under `fonts/`. */
export function fontSheets(ids: Iterable<string>): string[] {
  const out: string[] = [];
  for (const id of ids) {
    if (!folder(pkgOf(id))) continue;
    if (STATIC[id]) out.push(...STATIC[id].map((f) => `fonts/${id}/${f}`));
    else out.push(`fonts/${id}/${id === 'archivo' ? 'wdth.css' : 'index.css'}`, ...(ITALIC.has(id) ? [`fonts/${id}/wght-italic.css`] : []));
  }
  return out;
}

/** `fonts/<id>/<file>` from the packages above. */
export async function fontFile(file: string): Promise<{ body: Buffer; type: string } | null> {
  const m = /^fonts\/([a-z0-9-]+)\/((?:files\/)?[a-z0-9.-]+\.(css|woff2|woff))$/i.exec(file);
  const dir = m && fontById(m[1]) ? folder(pkgOf(m[1])) : null;
  if (!m || !dir) return null;
  return { body: await fs.readFile(path.join(dir, m[2])), type: m[3] === 'css' ? 'text/css' : `font/${m[3]}` };
}
