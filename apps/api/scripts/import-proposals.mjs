/**
 * Turns COdesign's two hand-made HTML proposals into the Graphite and Line templates, page for page:
 *
 *   node apps/api/scripts/import-proposals.mjs <Doreen proposal.html> <Make Your Room.html>
 *
 * Every text, card, rule, table and picture is measured in the browser and becomes a native slide element at the same
 * place, size and style. The interactive parts keep their code as widgets, with their content as editable data. Five
 * pages of the Doreen proposal are flat pictures: their words are fitted again as text over the cleaned picture.
 *
 * Writes apps/api/src/decks/template-pages.ts and apps/web/public/templates/{graphite,line}/. After a change, raise
 * the templates' `version` in template-seeds.ts.
 */
import { chromium } from 'playwright';
import sharp from 'sharp';
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { graphiteWidgets, lineWidgets } from './proposal-widgets.mjs';
import { FLAT_PAGES, rebuildFlat } from './proposal-flat.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const [doreen, room] = process.argv.slice(2);
if (!doreen || !room) throw new Error('Give both HTML files: <Doreen proposal.html> <Make Your Room.html>');
const PUBLIC = join(root, 'apps/web/public/templates');
const collectJs = readFileSync(join(here, 'proposal-collect.js'), 'utf8');
const r3 = (n) => Math.round(n * 1000) / 1000;

for (const d of ['graphite', 'line']) {
  rmSync(join(PUBLIC, d), { recursive: true, force: true });
  mkdirSync(join(PUBLIC, d), { recursive: true });
}

// ---------- items → slide elements ----------

/** Elements inside one card move together: every filled / outlined shape groups what lies on it. */
function groupCards(els) {
  const inside = (a, b) => {
    const t = 0.15;
    const [aw, ah] = [a.box.w ?? 0, a.box.h ?? 0];
    return a.box.x >= b.box.x - t && a.box.y >= b.box.y - t && a.box.x + aw <= b.box.x + b.box.w + 1 && a.box.y + ah <= b.box.y + b.box.h + t;
  };
  let n = 0;
  els.forEach((card, i) => {
    const pic = card.kind === 'image' && card.card;
    delete card.card;
    if (!pic && !(card.kind === 'shape' && card.box.w > 5 && card.box.h > 8)) return;
    const on = els.filter((e, j) => j > i && !e.group && e.kind !== 'widget' && inside(e, card));
    if (on.length && !card.group) for (const e of [card, ...on]) e.group = `card-${n + 1}`;
    if (on.length) n++;
  });
  return els;
}

const TOKENS = { graphite: [[/Doreen Group/g, '{client}']], line: [[/Make Your Room/g, '{client}']] };
function tokens(el, skin) {
  if (el.kind !== 'text') return el;
  for (const [a, b] of TOKENS[skin]) {
    el.value = el.value.replace(a, b);
    if (el.rich) el.rich = el.rich.replace(a, b);
  }
  return el;
}

// ---------- widgets ----------

/**
 * The page's CSS for a widget: units fixed to the page as designed, matching media rules only. Read from the source
 * (the browser's own copy loses `font: … var(--x)`).
 */
async function cssOf(page, units) {
  const source = await page.evaluate(() => [...document.querySelectorAll('style')].map((s) => s.textContent).join('\n'));
  const fix = (t) => t.replace(/(-?\d*\.?\d+)(vw|vh|cqw)\b/g, (m, n, u) => `${Math.round(Number(n) * units[u] * 1000) / 1000}px`);
  const blocks = (text) => {
    const out = [];
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      let depth = 1;
      let j = open + 1;
      while (depth && j < text.length) {
        if (text[j] === '{') depth++;
        else if (text[j] === '}') depth--;
        j++;
      }
      out.push([text.slice(i, open).trim(), text.slice(open + 1, j - 1).trim()]);
      i = j;
    }
    return out;
  };
  const out = [];
  const read = async (text) => {
    for (const [head, body] of blocks(text)) {
      if (head.startsWith('@media')) {
        if (!/prefers-reduced-motion/.test(head) && (await page.evaluate((q) => matchMedia(q).matches, head.slice(6)))) await read(body);
      } else if (head.startsWith('@keyframes')) out.push({ key: head.slice(10).trim(), css: `${head}{${fix(body)}}` });
      else if (!head.startsWith('@')) out.push({ sel: head, css: fix(body) });
    }
  };
  await read(source.replace(/\/\*[\s\S]*?\*\//g, ''));
  return out;
}

function pruneCss(rules, code) {
  code += ' on dr light '; // set by every widget's own script
  const has = (word) => new RegExp(`(^|[^\\w-])${word.replace(/[-]/g, '\\-')}($|[^\\w-])`).test(code);
  const splitSel = (s) => s.split(/,(?![^(]*\))/).map((x) => x.trim());
  const kept = [];
  for (const r of rules) {
    if (r.key !== undefined) continue;
    const sel = splitSel(r.sel).filter((s) => (s.replace(/:not\([^)]*\)/g, '').match(/[.#][A-Za-z][\w-]*/g) ?? []).every((t) => has(t.slice(1))));
    if (sel.length && r.css) kept.push(`${sel.join(',')}{${r.css}}`);
  }
  const text = kept.join('\n') + code;
  for (const r of rules) if (r.key !== undefined && text.includes(r.key)) kept.push(r.css);
  kept.push('@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}.rv,.fd,.blk{opacity:1;transform:none}}');
  return kept.join('\n');
}

const json = (d) => JSON.stringify(d, null, 1).replace(/</g, '\\u003c');

function widgetHtml({ title, css, body, W, H, region, data, js, start, dark, extra = '' }) {
  const hasData = Object.keys(data).length > 0;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>
${css}
html,body{height:100%;margin:0;overflow:hidden;background:transparent!important}
.pg{position:absolute;left:${-region.x}px;top:${-region.y}px;width:${W}px;height:${H}px}
.pg>.slide{position:absolute;inset:0;width:100%;height:100%;flex:none;overflow:visible;background:transparent!important}
.lifted{visibility:hidden!important}
${extra}</style></head>
<body class="${dark ? '' : 'light'}"><div class="pg">
${body}
</div>
${hasData ? `<script type="application/json" id="data">\n${json(data)}\n</script>\n` : ''}<script>
${hasData ? "const D=JSON.parse(document.getElementById('data').textContent);\n" : ''}const $=s=>document.querySelector(s);
${data.labels ? "document.querySelectorAll('[data-t]').forEach(e=>{const v=D.labels[e.dataset.t];if(v!=null)e.textContent=v});\n" : ''}${js}
document.querySelectorAll('.ill [pathLength]').forEach(el=>{const L=Math.ceil(el.getTotalLength())+2;el.removeAttribute('pathLength');el.style.setProperty('--len',L);el.classList.add('dr')});
document.querySelectorAll('.ill .dl').forEach(el=>el.style.setProperty('--len',Math.ceil(el.getTotalLength())+2));
requestAnimationFrame(()=>{$('.slide').classList.add('on');${start ?? ''}});
</script></body></html>`;
}

/** Marks the slide's lifted parts, turns its fixed words into data, and returns its markup and the area it needs. */
const prepare = (page, index, opts) =>
  page.evaluate(
    ({ index, opts, units }) => {
      const src = document.querySelectorAll('.slide')[index];
      const s = src.cloneNode(true);
      const live = [...src.querySelectorAll('*')];
      const copy = [...s.querySelectorAll('*')];
      const lifted = new Set(opts.lift.flatMap((q) => [...src.querySelectorAll(q)]));
      const isLifted = (el) => [...lifted].some((l) => l === el || l.contains(el));
      const P = src.getBoundingClientRect();
      const labels = {};
      let area = null;
      live.forEach((el, i) => {
        if (lifted.has(el)) copy[i].classList.add('lifted');
        if (isLifted(el)) return;
        const own = el.children.length === 0 ? el.textContent.trim() : '';
        if (opts.labels && own && !el.closest('[id]:not(svg):not(.ly)')?.matches('button,p,nav,div,g,span') && !el.id && !el.closest('button')) {
          copy[i].dataset.t = own;
          labels[own] = own;
        }
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const drawn = el.closest('svg') || own || el.matches('button,input') || cs.borderTopWidth !== '0px' || cs.backgroundColor !== 'rgba(0, 0, 0, 0)';
        if (!drawn || !r.width || cs.display === 'none') return;
        if (!area) area = { l: r.left, t: r.top, r: r.right, b: r.bottom };
        else area = { l: Math.min(area.l, r.left), t: Math.min(area.t, r.top), r: Math.max(area.r, r.right), b: Math.max(area.b, r.bottom) };
      });
      if (opts.area) {
        const a = src.querySelector(opts.area).getBoundingClientRect();
        // A demo taller than its box shows in full, as on the page.
        area = { l: a.left, t: a.top, r: a.right, b: opts.margin === 0 ? Math.max(a.bottom, area?.b ?? 0) : a.bottom };
      }
      const m = opts.margin ?? 14;
      const x = Math.max(0, Math.floor(area.l - P.left - m));
      const y = Math.max(0, Math.floor(area.t - P.top - m));
      const region = { x, y, w: Math.min(P.width, Math.ceil(area.r - P.left + m)) - x, h: Math.min(P.height, Math.ceil(area.b - P.top + m)) - y };
      s.classList.remove('on');
      s.querySelectorAll('[id]').forEach((e) => {
        // What the script fills starts empty.
        if (opts.empty?.includes(e.id)) e.innerHTML = '';
      });
      s.querySelectorAll('template').forEach((t) => t.remove());
      const html = s.outerHTML.replace(/(-?\d*\.?\d+)(vw|vh|cqw)\b/g, (m2, n, u) => `${Number(n) * units[u]}px`);
      return { html, region, labels };
    },
    { index, opts, units: opts.units },
  );

const widgetEl = (name, html, region, W, H) => ({
  kind: 'widget',
  name,
  html,
  width: region.w,
  box: { x: r3((region.x / W) * 100), y: r3((region.y / H) * 100), w: r3((region.w / W) * 100), h: r3((region.h / H) * 100) },
});

// ---------- Line: Make Your Room ----------

async function line(browser) {
  const [W, H] = [1440, 810];
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.goto(pathToFileURL(resolve(room)).href);
  const units = { vw: W / 100, vh: H / 100, cqw: W / 100 };
  const css = await cssOf(page, units); // before the measuring styles below
  await page.addStyleTag({ content: '.bot{display:none!important}.rv,.rv *{transition:none!important}.rv{opacity:1!important;transform:none!important}.cap span,.mat span{animation:none!important}' });
  await page.evaluate(() => document.fonts.ready);
  await page.addScriptTag({ content: collectJs });
  const src = await page.evaluate(() => [...document.querySelectorAll('script')].map((s) => s.textContent).join('\n'));
  const logo = await page.evaluate(() => document.querySelector('.top svg').outerHTML);
  for (const [name, c] of [['white', '#ffffff'], ['black', '#000000']]) {
    writeFileSync(join(PUBLIC, 'line', `mark-${name}.svg`), logo.replace(/<svg /, '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/currentColor/g, c).replace(/class="[^"]*"/, ''));
  }
  writeFileSync(join(PUBLIC, 'graphite', 'mark.svg'), readFileSync(join(PUBLIC, 'line', 'mark-white.svg'), 'utf8').replace(/#ffffff/g, '#f2f1ee'));
  const LABELS = ['Cover', 'The problem', 'Six steps', 'Finishes', 'Fit', 'Photo to 3D', 'Walk through', 'Bring your own', 'On your website', 'Getting started', 'Investment option 1', 'Investment option 2', 'Terms and conditions', 'Closing'];
  const count = await page.locator('.slide').count();
  const live = new Map(lineWidgets(src).map((w) => [w.page, w]));
  const out = [];
  for (let i = 0; i < count; i++) {
    await page.evaluate((i) => {
      const d = document.getElementById('deck');
      d.style.scrollBehavior = 'auto';
      d.scrollLeft = i * d.clientWidth;
    }, i);
    await page.waitForTimeout(500);
    const w = live.get(i + 1);
    const tone = await page.evaluate((i) => {
      const s = document.querySelectorAll('.slide')[i];
      return s.classList.contains('lt') ? 'light' : s.classList.contains('nv') ? 'navy' : 'dark';
    }, i);
    const flat = { light: '#ffffff', navy: '#06080f', dark: '#000000' }[tone];
    const items = await page.evaluate(
      ({ i, roots, flat }) => window.__collect(document.querySelectorAll('.slide')[i], { roots, flat }),
      { i, roots: w ? w.lift : null, flat },
    );
    // The frame every page shares: the mark and the product's name.
    const frame = await page.evaluate(
      ({ flat }) => {
        const top = document.querySelector('.top');
        const m = top.querySelector('svg').getBoundingClientRect();
        return { mark: { x: m.left, y: m.top, w: m.width, h: m.height }, name: window.__collect(document.querySelector('.top'), { flat, frame: true }) };
      },
      { flat },
    );
    const topH = await page.evaluate(() => document.querySelector('.top').getBoundingClientRect().height);
    const name = frame.name.find((x) => x.kind === 'text');
    name.box.y = r3((name.box.y * topH) / H);
    name.role = 'eyebrow';
    name.style.color = tone === 'light' ? '#000000' : '#ffffff';
    const els = [
      {
        kind: 'image', src: `/templates/line/mark-${tone === 'light' ? 'black' : 'white'}.svg`, alt: 'COdesign', frame: 'none',
        box: { x: r3((frame.mark.x / W) * 100), y: r3((frame.mark.y / H) * 100), w: r3((frame.mark.w / W) * 100) },
      },
      tokens(name, 'line'),
    ];
    if (w) {
      const ids = ['steps', 'schemes', 'wsw', 'fsw', 'beds', 'wards', 'scene', 'wseg', 'hint', 'byoseg', 'flow', 'cards', 'cards2', 'agrid', 'agrid2', 's4n', 's4h', 's4c', 'mat', 'fitmsg', 'wh', 'wc', 'ahint', 'ahint2'];
      const prep = await prepare(page, i, { lift: w.lift, labels: w.labels, empty: ids, units, area: w.js ? '.in' : undefined });
      const data = { ...w.data, ...(w.labels && Object.keys(prep.labels).length ? { labels: prep.labels } : {}) };
      const html = widgetHtml({
        title: LABELS[i], css: pruneCss(css, prep.html + w.js), body: prep.html, W, H, region: prep.region, data, js: w.js, start: w.start, dark: tone !== 'light',
      });
      els.push(widgetEl(LABELS[i], html, prep.region, W, H));
    }
    for (const it of items) {
      if (it.kind === 'svg') continue; // the star in the .free pill is drawn below
      els.push(tokens(it, 'line'));
    }
    // The small star in the price pages' pill.
    const star = items.find((x) => x.kind === 'svg');
    if (star) {
      writeFileSync(join(PUBLIC, 'line', 'star.svg'), star.html.replace(/<svg /, '<svg xmlns="http://www.w3.org/2000/svg" '));
      els.push({ kind: 'image', src: '/templates/line/star.svg', alt: '', frame: 'none', box: star.box, ...(star.anim ? { anim: star.anim } : {}) });
    }
    out.push({
      id: `s-line-${i + 1}`,
      label: LABELS[i],
      type: i === 0 ? 'title' : i === count - 1 ? 'closing' : 'body',
      surface: tone === 'navy' ? 'custom' : tone,
      ...(tone === 'navy' ? { surfaceColor: '#06080f' } : {}),
      elements: groupCards(els),
    });
  }
  await page.close();
  return out;
}

// ---------- Graphite: Doreen Group ----------

async function graphite(browser) {
  const [W, H] = [1920, 1080];
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const file = readFileSync(resolve(doreen), 'utf8');
  await page.goto(pathToFileURL(resolve(doreen)).href);
  const units = { vw: W / 100, vh: H / 100, cqw: W / 100 };
  const css = await cssOf(page, units); // before the measuring styles below
  await page.addStyleTag({ content: '#bar,#notes{display:none!important}.slide,.slide *{animation:none!important;transition:none!important}' });
  await page.evaluate(() => document.fonts.ready);
  await page.addScriptTag({ content: collectJs });
  const src = await page.evaluate(() => [...document.querySelectorAll('script')].map((s) => s.textContent).join('\n</script>'));
  const parts = graphiteWidgets(src);
  const pictures = Object.fromEntries([...file.matchAll(/"([0-9a-f]{32})"\s*:\s*"data:image\/webp;base64,([^"]+)"/g)].map((m) => [m[1], Buffer.from(m[2], 'base64')]));
  const names = {};
  const picture = (key) => {
    names[key] ??= `/templates/graphite/${key.slice(0, 8)}.webp`;
    writeFileSync(join(PUBLIC, 'graphite', `${key.slice(0, 8)}.webp`), pictures[key]);
    return names[key];
  };
  const LABELS = {
    cover: 'Cover', contents: 'Contents', audiences: 'Understanding the brief', voice: 'Voice and tagline', website: 'The website', sitemap: 'Sitemap',
    cofactors: 'The CO-Factors', speed: 'Speed', mobile: 'Mobile first', ownership: 'Ownership', library: 'Our library', effort: 'Effort', components: 'Components',
    whatyouget: 'What you get', specs: 'Tech specifications', lookfeel: 'Look and feel', 'ref-home1': 'Reference · Homepage 1', 'ref-home2': 'Reference · Homepage 2',
    'ref-home3': 'Reference · Homepage 3', 'ref-business': 'Reference · Business', 'ref-sustain': 'Reference · Sustainability', 'ref-news': 'Reference · Newsroom',
    workflow: 'Workflow', timeline: 'Timeline', budget: 'Budget', rates: 'Rate card', payment: 'Payment terms', terms1: 'General terms', questions: 'What we need', next: 'Next steps', closing: 'Closing',
  };
  const list = await page.evaluate(() =>
    [...document.querySelectorAll('.slide')].map((s) => ({ id: s.dataset.id, hidden: s.hidden, notes: s.querySelector('template.notes')?.content.textContent.replace(/\n\d+\s*$/, '').trim() || '' })),
  );
  const out = [];
  for (const [i, s] of list.entries()) {
    await page.evaluate((id) => document.querySelectorAll('.slide').forEach((x) => ((x.hidden = false), x.classList.toggle('on', x.dataset.id === id))), s.id);
    await page.waitForTimeout(60);
    let els = [];
    let bg;
    if (FLAT_PAGES[s.id]) {
      const flat = await rebuildFlat(page, s.id, pictures[Object.keys(pictures).find((k) => k.startsWith(FLAT_PAGES[s.id].picture))], join(PUBLIC, 'graphite'));
      ({ bg, elements: els } = flat);
    } else {
      const items = await page.evaluate((id) => window.__collect(document.querySelector(`.slide[data-id="${id}"]`), { skip: ['.livebox'], rise: 0.9 }), s.id);
      const [pic, grain] = items.filter((x) => x.kind === 'bg');
      if (pic) bg = { src: picture(pic.key), ...(grain ? { over: { src: picture(grain.key), opacity: grain.opacity } } : {}) };
      let svgs = 0;
      for (const it of items) {
        if (it.kind === 'bg') continue;
        if (it.kind === 'image') {
          // Shown stretched to an exact size: saved at that shape.
          const file = `${it.key.slice(0, 8)}.webp`;
          const m = await sharp(pictures[it.key]).metadata();
          const w = Math.min(m.width, 1920);
          await sharp(pictures[it.key]).resize(w, Math.round(w / it.ratio), { fit: 'fill' }).webp({ quality: 90 }).toFile(join(PUBLIC, 'graphite', file));
          els.push({ kind: 'image', src: `/templates/graphite/${file}`, alt: it.alt || LABELS[s.id], frame: 'none', box: it.box });
        } else if (it.kind === 'svg') {
          const file = `${s.id}-${++svgs}.svg`;
          writeFileSync(join(PUBLIC, 'graphite', file), it.html.replace(/<svg /, '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/ style="[^"]*"/, '').replace(/currentColor/g, it.color));
          els.push({ kind: 'image', src: `/templates/graphite/${file}`, alt: it.alt, frame: 'none', box: it.box, ...(it.anim ? { anim: it.anim } : {}) });
        } else els.push(it);
      }
      const part = parts[s.id];
      if (part) {
        const ids = ['lib', 'phases', 'ptot', 'klist', 'kstyle', 'kcol', 'kbody', 'tok'];
        const prep = await prepare(page, i, { lift: [], labels: part.labels, empty: ids, units, area: '.livebox', margin: 0 });
        // Only the live box, at its place on the page.
        const body = await page.evaluate(({ html }) => {
          const t = document.createElement('div');
          t.innerHTML = html;
          const slide = t.firstElementChild;
          const live = slide.querySelector('.livebox');
          slide.replaceChildren(live);
          return slide.outerHTML;
        }, prep);
        const labels = Object.fromEntries(Object.entries(prep.labels).filter(([k]) => body.includes(`data-t="${k.replace(/&/g, '&amp;')}"`)));
        const data = { ...part.data, ...(Object.keys(labels).length ? { labels } : {}) };
        const js = "const vis=()=>true;\n" + part.js;
        els.push(widgetEl(part.name, widgetHtml({ title: part.name, css: pruneCss(css, body + js), body, W, H, region: prep.region, data, js, dark: true, extra: '.slide{display:block!important}\n' }), prep.region, W, H));
      }
    }
    els.forEach((e) => tokens(e, 'graphite'));
    out.push({
      id: `s-graphite-${s.id}`,
      label: LABELS[s.id] ?? s.id,
      type: s.id === 'cover' ? 'title' : s.id === 'closing' ? 'closing' : ['website', 'cofactors', 'lookfeel'].includes(s.id) ? 'section' : 'body',
      surface: 'custom',
      surfaceColor: '#0b0c0e',
      ...(bg ? { bg } : {}),
      ...(s.hidden ? { hidden: true } : {}),
      ...(s.notes ? { notes: s.notes } : {}),
      elements: groupCards(els),
    });
  }
  await page.close();
  return out;
}

const browser = await chromium.launch();
try {
  const [g, l] = await Promise.all([graphite(browser), line(browser)]);
  const file = join(root, 'apps/api/src/decks/template-pages.ts');
  writeFileSync(
    file,
    `// Generated by scripts/import-proposals.mjs from the two HTML proposals: don't edit by hand.
import type { DeckElement, SlidePicture, SlideType, SurfaceMode } from '@pm-deck/shared';

export interface TemplatePage {
  id: string;
  label: string;
  type: SlideType;
  surface: SurfaceMode;
  surfaceColor?: string;
  bg?: SlidePicture;
  hidden?: boolean;
  notes?: string;
  elements: DeckElement[];
}

/** The Doreen Group website proposal, page for page. */
export const GRAPHITE_PAGES = ${JSON.stringify(g, null, 1)} as unknown as TemplatePage[];

/** The Make Your Room proposal, page for page. */
export const LINE_PAGES = ${JSON.stringify(l, null, 1)} as unknown as TemplatePage[];
`,
  );
  console.log(`Graphite ${g.length} pages, Line ${l.length} pages, ${(readFileSync(file).length / 1024).toFixed(0)} KB`);
} finally {
  await browser.close();
}
