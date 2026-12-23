/**
 * Built-in interactive widgets: a pricing calculator, a stepper, a compare toggle and an option switcher. The PM edits
 * their data in the panel (`WidgetElement.preset`); `presetHtml` turns it into one self-contained document that runs
 * in the same sandboxed frame as any HTML widget, drawn in the slide's own colors and fonts. Pure strings, no DOM.
 */
import type { WidgetElement } from './deck';

export const WIDGET_PRESET_KINDS = ['pricing', 'stepper', 'compare', 'options'] as const;
export type WidgetPresetKind = (typeof WIDGET_PRESET_KINDS)[number];

export interface PricingItem {
  label: string;
  note?: string;
  price: number;
  /** Ticked when the slide opens. */
  on: boolean;
  /** Always included (can't be unticked). */
  fixed?: boolean;
}
export interface PricingData {
  title: string;
  currency: string;
  items: PricingItem[];
  /** VAT / tax in %, 0 = none. */
  vat: number;
  /** e.g. "per month"; empty = one-off. */
  period: string;
}

export interface StepperData {
  steps: { title: string; body: string }[];
  /** Seconds per step when it plays by itself; 0 = only on click. */
  auto: number;
}

export interface CompareData {
  title: string;
  a: string;
  b: string;
  rows: { label: string; a: string; b: string }[];
  /** Which side shows first. */
  start: 'a' | 'b';
}

export interface OptionsData {
  title: string;
  options: { label: string; title: string; body: string; image: string; color: string }[];
}

export type WidgetPreset =
  | { kind: 'pricing'; data: PricingData }
  | { kind: 'stepper'; data: StepperData }
  | { kind: 'compare'; data: CompareData }
  | { kind: 'options'; data: OptionsData };

export const WIDGET_PRESETS: { kind: WidgetPresetKind; label: string; hint: string; box: { w: number; h: number } }[] = [
  { kind: 'pricing', label: 'Pricing calculator', hint: 'Tick the parts of the project; the total adds up live', box: { w: 76, h: 64 } },
  { kind: 'stepper', label: 'Stepper', hint: 'Steps one at a time, on click or playing by itself', box: { w: 76, h: 56 } },
  { kind: 'compare', label: 'Compare toggle', hint: 'Flip between two options and watch the numbers change', box: { w: 64, h: 62 } },
  { kind: 'options', label: 'Option switcher', hint: 'Pick an option: its picture and words swap in', box: { w: 80, h: 64 } },
];

export function defaultPreset(kind: WidgetPresetKind): WidgetPreset {
  switch (kind) {
    case 'pricing':
      return {
        kind,
        data: {
          title: 'Build your project',
          currency: '৳',
          vat: 15,
          period: '',
          items: [
            { label: 'Discovery & UX', note: 'Workshops, sitemap, wireframes', price: 250000, on: true, fixed: true },
            { label: 'Visual design', note: 'Every page, desktop and phone', price: 350000, on: true },
            { label: 'Development', note: 'CMS, integrations, launch', price: 600000, on: true },
            { label: 'E-commerce', note: 'Catalogue, cart, payments', price: 400000, on: false },
            { label: 'Content & SEO', note: 'Writing, migration, search', price: 150000, on: false },
          ],
        },
      };
    case 'stepper':
      return {
        kind,
        data: {
          auto: 0,
          steps: [
            { title: 'Discover', body: 'We meet your team, study your users and agree what success looks like.' },
            { title: 'Design', body: 'Wireframes, then the full visual design, reviewed with you every week.' },
            { title: 'Build', body: 'We develop in sprints, with a staging site you can click through from day one.' },
            { title: 'Launch', body: 'Testing, training and a calm launch, then three months of care.' },
          ],
        },
      };
    case 'compare':
      return {
        kind,
        data: {
          title: 'Two ways to build it',
          a: 'Bespoke',
          b: 'Ready-made',
          start: 'a',
          rows: [
            { label: 'Time to launch', a: '16 weeks', b: '6 weeks' },
            { label: 'Design', a: 'Made for you', b: 'Adapted theme' },
            { label: 'Pages', a: 'Unlimited', b: 'Up to 12' },
            { label: 'Investment', a: '৳ 18,00,000', b: '৳ 7,50,000' },
          ],
        },
      };
    case 'options':
      return {
        kind,
        data: {
          title: 'Pick a direction',
          options: [
            { label: 'Calm', title: 'Calm and premium', body: 'Soft light, generous space, slow motion. Lets the product speak.', image: '', color: '#2f4858' },
            { label: 'Bold', title: 'Bold and loud', body: 'Big type, strong color, quick cuts. Made to be remembered.', image: '', color: '#d1495b' },
            { label: 'Warm', title: 'Warm and human', body: 'Photography of real people, rounded shapes, friendly words.', image: '', color: '#edae49' },
          ],
        },
      };
  }
}

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown, lo: number, hi: number, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const HEX = /^#[0-9a-f]{6}$/i;
const url = (v: unknown) => {
  const s = str(v, 3_000_000).trim();
  return /^(https?:\/\/|data:image\/)/i.test(s) ? s : '';
};

/** Check a preset from anywhere (a save, Ask AI, paste): known kinds and fields only, sane sizes. */
export function cleanPreset(raw: unknown): WidgetPreset | undefined {
  const r = raw as { kind?: unknown; data?: Record<string, unknown> } | null;
  if (!r || !(WIDGET_PRESET_KINDS as readonly string[]).includes(r.kind as string)) return undefined;
  const d = (r.data ?? {}) as Record<string, unknown>;
  const list = <T>(v: unknown, max: number, f: (x: Record<string, unknown>) => T) =>
    (Array.isArray(v) ? v : []).slice(0, max).map((x) => f((x ?? {}) as Record<string, unknown>));
  switch (r.kind as WidgetPresetKind) {
    case 'pricing':
      return {
        kind: 'pricing',
        data: {
          title: str(d.title, 120),
          currency: str(d.currency, 8),
          vat: num(d.vat, 0, 100),
          period: str(d.period, 30),
          items: list(d.items, 20, (x) => ({
            label: str(x.label, 80),
            note: str(x.note, 140) || undefined,
            price: num(x.price, 0, 1e12),
            on: !!x.on,
            fixed: !!x.fixed || undefined,
          })),
        },
      };
    case 'stepper':
      return {
        kind: 'stepper',
        data: { auto: num(d.auto, 0, 30), steps: list(d.steps, 12, (x) => ({ title: str(x.title, 80), body: str(x.body, 500) })) },
      };
    case 'compare':
      return {
        kind: 'compare',
        data: {
          title: str(d.title, 120),
          a: str(d.a, 40),
          b: str(d.b, 40),
          start: d.start === 'b' ? 'b' : 'a',
          rows: list(d.rows, 14, (x) => ({ label: str(x.label, 80), a: str(x.a, 80), b: str(x.b, 80) })),
        },
      };
    case 'options':
      return {
        kind: 'options',
        data: {
          title: str(d.title, 120),
          options: list(d.options, 8, (x) => ({
            label: str(x.label, 40),
            title: str(x.title, 100),
            body: str(x.body, 400),
            image: url(x.image),
            color: HEX.test(str(x.color, 7)) ? str(x.color, 7) : '#888888',
          })),
        },
      };
  }
}

/** The slide's colors and fonts a widget is drawn in. */
export interface WidgetLook {
  bg: string;
  fg: string;
  card: string;
  accent: string;
  brand: string;
  tone: 'dark' | 'light';
  /** CSS font-family lists. */
  display: string;
  body: string;
}

const cssValue = (v: string) => v.replace(/[<>{};]/g, '');

function shell(look: WidgetLook, css: string, body: string, script: string, data: unknown): string {
  const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, ' ');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<style>
:root{--bg:${cssValue(look.bg)};--fg:${cssValue(look.fg)};--card:${cssValue(look.card)};--accent:${cssValue(look.accent)};--brand:${cssValue(look.brand)};
--line:color-mix(in srgb,var(--fg) 14%,transparent);--soft:color-mix(in srgb,var(--fg) 6%,transparent);--muted:color-mix(in srgb,var(--fg) 62%,transparent);
--display:${cssValue(look.display)};--body:${cssValue(look.body)};color-scheme:${look.tone === 'dark' ? 'dark' : 'light'}}
*{box-sizing:border-box}
html,body{margin:0;height:100%;background:transparent;color:var(--fg);font-family:var(--body);font-size:18px;line-height:1.45;-webkit-font-smoothing:antialiased}
body{display:flex;flex-direction:column;justify-content:center;padding:6px;overflow:hidden}
button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
.ttl{margin:0 0 18px;font-family:var(--display);font-size:30px;font-weight:500;line-height:1.15;letter-spacing:-.01em}
.ttl:empty{display:none}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
${css}
</style></head><body>${body}
<script>var D=${json};
function h(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
${script}</script></body></html>`;
}

const PRICING = {
  css: `.wrap{display:grid;grid-template-columns:1fr 300px;gap:22px;align-items:stretch}
.rows{display:grid;gap:8px;align-content:start}
.row{display:grid;grid-template-columns:24px 1fr auto;gap:14px;align-items:center;width:100%;padding:13px 16px;border:1px solid var(--line);border-radius:12px;background:var(--soft);text-align:left;transition:border-color .2s,background .2s,opacity .2s}
.row:hover{border-color:color-mix(in srgb,var(--fg) 30%,transparent)}
.row.off{opacity:.55;background:transparent}
.row.fixed{cursor:default}
.box{width:22px;height:22px;border-radius:6px;border:1.5px solid var(--muted);display:grid;place-items:center;transition:background .2s,border-color .2s}
.row.on .box{background:var(--accent);border-color:var(--accent)}
.box svg{width:13px;height:13px;stroke:var(--bg);stroke-width:3;fill:none;opacity:0;transition:opacity .2s}
.row.on .box svg{opacity:1}
.lb{font-weight:500}.nt{display:block;color:var(--muted);font-size:14px}
.pr{font-variant-numeric:tabular-nums;white-space:nowrap}
.tag{font-size:12px;color:var(--muted);border:1px solid var(--line);border-radius:99px;padding:1px 8px;margin-left:8px}
.sum{display:flex;flex-direction:column;justify-content:flex-end;gap:10px;padding:22px;border-radius:16px;background:var(--card);border:1px solid var(--line)}
.sl{display:flex;justify-content:space-between;color:var(--muted);font-size:15px;font-variant-numeric:tabular-nums}
.tot{border-top:1px solid var(--line);padding-top:12px;margin-top:4px}
.tot span{display:block;color:var(--muted);font-size:14px}
.tot b{display:block;font-family:var(--display);font-size:40px;font-weight:500;line-height:1.1;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.per{color:var(--muted);font-size:14px}`,
  body: `<h2 class="ttl" id="t"></h2><div class="wrap"><div class="rows" id="r"></div><div class="sum"><div class="sl"><span>Subtotal</span><span id="s"></span></div><div class="sl" id="vr"><span id="vl"></span><span id="v"></span></div><div class="tot"><span>Estimated total</span><b id="tt"></b><span class="per" id="p"></span></div></div></div>`,
  script: `var c=D.currency||'',loc=/৳|tk|bdt|₹|inr/i.test(c)?'en-IN':'en-US';
function f(n){return (c?c+' ':'')+Math.round(n).toLocaleString(loc)}
document.getElementById('t').textContent=D.title||'';
var R=document.getElementById('r'),shown=0,raf=0;
var ck='<svg viewBox="0 0 16 16"><path d="M3 8.5l3.2 3L13 4.5"/></svg>';
D.items.forEach(function(it,i){var b=h('button','row');b.type='button';var bx=h('span','box');bx.innerHTML=ck;
var m=h('span');var l=h('span','lb',it.label);m.appendChild(l);if(it.fixed)l.appendChild(h('span','tag','Included'));if(it.note)m.appendChild(h('span','nt',it.note));
b.appendChild(bx);b.appendChild(m);b.appendChild(h('span','pr',f(it.price)));
if(it.fixed){it.on=true;b.classList.add('fixed');b.tabIndex=-1}
b.onclick=function(){if(it.fixed)return;it.on=!it.on;draw()};it.el=b;R.appendChild(b)});
function draw(){var s=0;D.items.forEach(function(it){it.el.classList.toggle('on',!!it.on);it.el.classList.toggle('off',!it.on);if(it.on)s+=it.price});
var v=s*(D.vat||0)/100;document.getElementById('s').textContent=f(s);
document.getElementById('vr').style.display=D.vat?'':'none';document.getElementById('vl').textContent='VAT '+D.vat+'%';document.getElementById('v').textContent=f(v);
document.getElementById('p').textContent=D.period||'';count(s+v)}
function count(to){cancelAnimationFrame(raf);var from=shown,t0=performance.now();(function step(t){var k=Math.min(1,(t-t0)/450);k=1-Math.pow(1-k,3);shown=from+(to-from)*k;document.getElementById('tt').textContent=f(shown);if(k<1)raf=requestAnimationFrame(step)})(t0)}
draw();`,
};

const STEPPER = {
  css: `.bar{display:flex;gap:6px;margin-bottom:26px}
.st{flex:1;display:grid;gap:10px;text-align:left;color:var(--muted);transition:color .25s}
.st i{display:block;height:3px;border-radius:3px;background:var(--line);overflow:hidden}
.st i b{display:block;height:100%;width:0;background:var(--accent)}
.st.done i b{width:100%}
.st.on{color:var(--fg)}
.st.on i b{width:100%;transition:width .5s ease}
.st.play i b{width:0;animation:fill var(--d) linear forwards}
@keyframes fill{to{width:100%}}
.st span{font-size:14px;font-weight:500;letter-spacing:.02em}
.st em{font-style:normal;font-variant-numeric:tabular-nums;margin-right:8px;opacity:.7}
.stage{position:relative;min-height:170px}
.pane{position:absolute;inset:0;opacity:0;transform:translateY(12px);transition:opacity .45s,transform .45s;pointer-events:none}
.pane.on{opacity:1;transform:none;position:relative;pointer-events:auto}
.pane h3{margin:0 0 12px;font-family:var(--display);font-size:42px;font-weight:500;line-height:1.08;letter-spacing:-.02em}
.pane p{margin:0;max-width:44em;color:var(--muted);font-size:20px}
.nav{display:flex;align-items:center;gap:10px;margin-top:26px}
.nav button{width:42px;height:42px;border-radius:50%;border:1px solid var(--line);display:grid;place-items:center;transition:background .2s}
.nav button:hover{background:var(--soft)}
.nav button:disabled{opacity:.3;cursor:default}
.nav svg{width:16px;height:16px;stroke:currentColor;stroke-width:2;fill:none}
.cnt{color:var(--muted);font-size:14px;font-variant-numeric:tabular-nums;margin-left:6px}`,
  body: `<div class="bar" id="b"></div><div class="stage" id="g"></div><div class="nav"><button type="button" id="pv" aria-label="Previous step"><svg viewBox="0 0 16 16"><path d="M10 3L5 8l5 5"/></svg></button><button type="button" id="nx" aria-label="Next step"><svg viewBox="0 0 16 16"><path d="M6 3l5 5-5 5"/></svg></button><span class="cnt" id="c"></span></div>`,
  script: `var S=D.steps,B=document.getElementById('b'),G=document.getElementById('g'),at=0,timer=0,auto=D.auto>0;
S.forEach(function(s,i){var t=h('button','st');t.type='button';t.appendChild(h('i')).appendChild(h('b'));var l=h('span');l.appendChild(h('em',null,String(i+1).padStart(2,'0')));l.appendChild(document.createTextNode(s.title));t.appendChild(l);
t.onclick=function(){stop();go(i)};B.appendChild(t);var p=h('div','pane');p.appendChild(h('h3',null,s.title));p.appendChild(h('p',null,s.body));G.appendChild(p)});
function go(i){at=(i+S.length)%S.length;[].forEach.call(B.children,function(t,j){t.classList.toggle('on',j===at);t.classList.toggle('done',j<at);t.classList.remove('play')});
[].forEach.call(G.children,function(p,j){p.classList.toggle('on',j===at)});document.getElementById('c').textContent='Step '+(at+1)+' of '+S.length;
document.getElementById('pv').disabled=!auto&&at===0;document.getElementById('nx').disabled=!auto&&at===S.length-1;
if(auto){var t=B.children[at];void t.offsetWidth;t.style.setProperty('--d',D.auto+'s');t.classList.add('play');clearTimeout(timer);timer=setTimeout(function(){go(at+1)},D.auto*1000)}}
function stop(){auto=false;clearTimeout(timer)}
document.getElementById('pv').onclick=function(){stop();go(at-1)};document.getElementById('nx').onclick=function(){stop();go(at+1)};
if(S.length)go(0);`,
};

const COMPARE = {
  css: `.sw{position:relative;display:inline-grid;grid-template-columns:1fr 1fr;padding:4px;border-radius:99px;border:1px solid var(--line);background:var(--soft);margin-bottom:22px}
.sw button{position:relative;z-index:1;padding:9px 22px;border-radius:99px;font-weight:500;color:var(--muted);transition:color .3s;white-space:nowrap}
.sw button.on{color:var(--bg)}
.th{position:absolute;top:4px;bottom:4px;left:4px;width:calc(50% - 4px);border-radius:99px;background:var(--fg);transition:transform .35s cubic-bezier(.3,.7,.2,1)}
.sw.b .th{transform:translateX(100%)}
.rows{display:grid;border-top:1px solid var(--line)}
.r{display:grid;grid-template-columns:1fr auto;gap:20px;align-items:baseline;padding:14px 2px;border-bottom:1px solid var(--line)}
.r span{color:var(--muted)}
.v{position:relative;font-family:var(--display);font-size:24px;font-weight:500;text-align:right;font-variant-numeric:tabular-nums}
.v b{display:inline-block;font-weight:inherit;transition:opacity .25s,transform .25s}
.v b.out{opacity:0;transform:translateY(-8px)}
.r.chg .v b{color:var(--fg)}
.r.same .v{opacity:.6}`,
  body: `<h2 class="ttl" id="t"></h2><div class="sw" id="sw" role="radiogroup"><span class="th"></span><button type="button" role="radio" id="ba"></button><button type="button" role="radio" id="bb"></button></div><div class="rows" id="r"></div>`,
  script: `document.getElementById('t').textContent=D.title||'';var side=D.start==='b'?'b':'a',R=document.getElementById('r');
document.getElementById('ba').textContent=D.a;document.getElementById('bb').textContent=D.b;
D.rows.forEach(function(r){var e=h('div','r'+(r.a===r.b?' same':''));e.appendChild(h('span',null,r.label));var v=h('div','v');var b=h('b',null,r[side]);v.appendChild(b);e.appendChild(v);r.b_=b;R.appendChild(e)});
function set(s,first){side=s;var sw=document.getElementById('sw');sw.classList.toggle('b',s==='b');
['a','b'].forEach(function(k){var x=document.getElementById('b'+k);x.classList.toggle('on',k===s);x.setAttribute('aria-checked',k===s)});
D.rows.forEach(function(r){if(first){r.b_.textContent=r[s];return}if(r.b_.textContent===r[s])return;r.b_.classList.add('out');setTimeout(function(){r.b_.textContent=r[s];r.b_.classList.remove('out')},200)})}
document.getElementById('ba').onclick=function(){set('a')};document.getElementById('bb').onclick=function(){set('b')};set(side,true);`,
};

const OPTIONS = {
  css: `.wrap{display:grid;grid-template-columns:1.15fr 1fr;gap:34px;align-items:center;height:100%}
.pic{position:relative;height:100%;min-height:200px;border-radius:16px;overflow:hidden;background:var(--soft)}
.pic div{position:absolute;inset:0;opacity:0;transition:opacity .5s;background-size:cover;background-position:center}
.pic div.on{opacity:1}
.tabs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:24px}
.tab{display:inline-flex;align-items:center;gap:9px;padding:9px 16px 9px 10px;border-radius:99px;border:1px solid var(--line);color:var(--muted);font-weight:500;transition:border-color .2s,color .2s,background .2s}
.tab i{width:18px;height:18px;border-radius:50%;box-shadow:inset 0 0 0 1px rgb(127 127 127 / .35)}
.tab.on{color:var(--fg);border-color:var(--fg);background:var(--soft)}
.txt{position:relative;min-height:150px}
.txt div{position:absolute;inset:0;opacity:0;transform:translateY(10px);transition:opacity .4s,transform .4s;pointer-events:none}
.txt div.on{opacity:1;transform:none;position:relative}
.txt h3{margin:0 0 10px;font-family:var(--display);font-size:36px;font-weight:500;line-height:1.1;letter-spacing:-.02em}
.txt p{margin:0;color:var(--muted)}`,
  body: `<div class="wrap"><div class="pic" id="pc"></div><div><h2 class="ttl" id="t"></h2><div class="tabs" id="tb"></div><div class="txt" id="tx"></div></div></div>`,
  script: `document.getElementById('t').textContent=D.title||'';var P=document.getElementById('pc'),T=document.getElementById('tb'),X=document.getElementById('tx');
D.options.forEach(function(o,i){var p=h('div');p.style.backgroundColor=o.color;if(o.image)p.style.backgroundImage='url("'+o.image.replace(/"/g,'%22')+'")';P.appendChild(p);
var t=h('button','tab');t.type='button';var d=h('i');d.style.background=o.color;t.appendChild(d);t.appendChild(document.createTextNode(o.label));t.onclick=function(){go(i)};T.appendChild(t);
var x=h('div');x.appendChild(h('h3',null,o.title));x.appendChild(h('p',null,o.body));X.appendChild(x)});
function go(i){[P,T,X].forEach(function(g){[].forEach.call(g.children,function(c,j){c.classList.toggle('on',j===i)})})}
if(D.options.length)go(0);`,
};

const PARTS: Record<WidgetPresetKind, { css: string; body: string; script: string }> = {
  pricing: PRICING,
  stepper: STEPPER,
  compare: COMPARE,
  options: OPTIONS,
};

/** The document a built-in widget runs as, in the slide's colors and fonts. */
export function presetHtml(preset: WidgetPreset, look: WidgetLook): string {
  const clean = cleanPreset(preset);
  if (!clean) return '';
  const p = PARTS[clean.kind];
  return shell(look, p.css, p.body, p.script, clean.data);
}

/** A new built-in widget element (Insert → Interactive). */
export function presetWidget(kind: WidgetPresetKind): WidgetElement {
  const def = WIDGET_PRESETS.find((p) => p.kind === kind)!;
  return {
    kind: 'widget',
    name: def.label,
    html: '',
    preset: defaultPreset(kind),
    box: { x: (100 - def.box.w) / 2, y: (100 - def.box.h) / 2 + 4, w: def.box.w, h: def.box.h },
  };
}

// ---------- AI-made widgets (POST /ai/widget, and "Copy prompt" for the PM's own AI) ----------

/** System rules for an interactive HTML element written by Claude. */
export const WIDGET_RULES = `You write one self-contained HTML document: an interactive element that runs on a presentation slide
(a calculator, a stepper, a comparison, a timeline, a configurator, a quiz, an animated chart, a small demo…), shown
by an agency to its client.
- Answer with the document only: first line <!-- name: A short name -->, then <!doctype html> and the page. No code fences.
- Self-contained: no <script src>, no stylesheet links, no web fonts, no fetch / XHR / WebSocket, no pictures from the
  web (draw with CSS, SVG or canvas; data: URLs are fine). It runs in a sandboxed frame that may have no network.
- Everything it shows that a person may want to change (words, labels, numbers, prices, colors, lists of steps or options)
  lives in ONE block: <script type="application/json" id="data">{…}</script> before the code, which starts with
  const D = JSON.parse(document.getElementById('data').textContent) and draws everything from D, whatever the length of
  its lists. Clear camelCase keys in plain English (steps, plans, title, price): the deck editor turns them into a form.
- The slide's look is given: use its colors as CSS variables on :root and its font-family lists exactly as given (the
  deck hands those fonts to the frame). html and body have a transparent background so the slide shows through;
  panels may use the card color. Keep contrast high: it is read on a big screen.
- It is laid out at the given width in px and the height of its box (100vh): design for that size, fill it, never
  scroll the page. Base text about 18px at 1000px wide; headings in the display font.
- Everything works by click or tap. Never use ArrowLeft / ArrowRight / ArrowUp / ArrowDown / Space / PageUp /
  PageDown / Escape: they move the presentation.
- Calm, smooth motion (transitions 200–600 ms); respect prefers-reduced-motion. Plain JavaScript, no frameworks.
  Compact: aim for 15–35 KB (never over 60 KB), no comments, draw repeated things with loops and small functions. Use the words the person gives; write any others in plain English.`;

/** What Claude is told about the slide (colors, fonts, size). */
export function widgetBrief(look: WidgetLook, size?: { w: number; h: number }): string {
  const s = size ? `${Math.round(size.w)} × ${Math.round(size.h)} px` : '1000 × 600 px';
  return `Slide look: background ${look.bg} (${look.tone} page), text ${look.fg}, card ${look.card}, accent ${look.accent}, client brand ${look.brand}.
Display font: ${look.display}. Text font: ${look.body}. Laid out at ${s}.`;
}

/** A ready prompt for the PM's own AI (Claude, ChatGPT…), with their idea if typed. */
export function widgetPrompt(look: WidgetLook, idea = '', size?: { w: number; h: number }): string {
  return `${WIDGET_RULES}\n\n${widgetBrief(look, size)}\n\nMake this: ${idea.trim() || '<describe the interactive element>'}`;
}
