'use client';

import { useEffect, useMemo, useRef } from 'react';
import type { BackdropProps } from './ImmersiveBackdrop';
import { placed } from './scenes';

/**
 * A PM's own background scene: their HTML (typically a canvas + WebGL shader) in a sandboxed
 * iframe. `sandbox="allow-scripts"` without `allow-same-origin` gives it an opaque origin: it
 * can't read the app, the session, cookies or storage. It never takes clicks (pointer-events
 * off), so the slide stays editable; the pointer is forwarded as a message instead.
 *
 * What the scene's code gets (see SCENE_API_DOC):
 *   window.scene: { colorA, colorB, background, intensity, noise, speed, grain, mouse,
 *                   reducedMotion, pointer: {x, y} (-0.5…0.5, y up), rgb(hex) → [r, g, b] 0–1 }
 *   a 'scene' event on window whenever the settings change,
 *   CSS variables --scene-a, --scene-b, --scene-bg on <html>.
 */

type SceneParams = Pick<
  BackdropProps,
  'colorA' | 'colorB' | 'background' | 'intensity' | 'noise' | 'speed' | 'grain' | 'mouse'
>;

const params = (p: BackdropProps): SceneParams => ({
  colorA: p.colorA,
  colorB: p.colorB,
  background: p.background,
  intensity: p.intensity,
  noise: p.noise,
  speed: p.speed,
  grain: p.grain,
  mouse: p.mouse ?? 0.5,
});

/** Runs first inside the frame: sets up window.scene and listens for settings from the page. */
const BOOT = `(function(){
var s=window.scene=Object.assign({pointer:{x:0,y:0},reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,
rgb:function(h){h=String(h).replace('#','');if(h.length===3)h=h.replace(/./g,'$&$&');var n=parseInt(h.slice(0,6),16);return[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255];}},__INITIAL__);
function css(){var r=document.documentElement.style;r.setProperty('--scene-a',s.colorA);r.setProperty('--scene-b',s.colorB);r.setProperty('--scene-bg',s.background);}
css();
addEventListener('message',function(e){if(e.source!==parent||!e.data)return;var d=e.data;
if(d.type==='pm-deck:pointer'){s.pointer=d.pointer;return;}
if(d.type==='pm-deck:scene'){Object.assign(s,d.scene);css();dispatchEvent(new CustomEvent('scene',{detail:s}));}});
})();`;

const BASE_CSS = 'html,body{margin:0;width:100%;height:100%;overflow:hidden}canvas{display:block}';

/** The frame's document: the PM's HTML with the boot script and base CSS in front of it. */
export function sceneDocument(html: string, initial: SceneParams): string {
  const boot = `<style>${BASE_CSS}</style><script>${BOOT.replace('__INITIAL__', () => JSON.stringify(initial).replace(/</g, '\\u003c'))}</script>`;
  const head = /<head(\s[^>]*)?>/i.exec(html);
  if (head) return html.slice(0, head.index + head[0].length) + boot + html.slice(head.index + head[0].length);
  const root = /<html(\s[^>]*)?>/i.exec(html);
  if (root) return html.slice(0, root.index + root[0].length) + `<head>${boot}</head>` + html.slice(root.index + root[0].length);
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${boot}</head><body>${html}</body></html>`;
}

export function CustomBackdrop({ html, onReady, ...props }: BackdropProps & { html: string; onReady?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  const current = params(props);
  const latest = useRef(current);
  latest.current = current;
  // A new document only when the code changes; settings travel as messages (no reload, no flash).
  const doc = useMemo(() => sceneDocument(html, latest.current), [html]);

  const post = (msg: unknown) => frame.current?.contentWindow?.postMessage(msg, '*');
  const sig = JSON.stringify(current);
  useEffect(() => {
    post({ type: 'pm-deck:scene', scene: latest.current });
  }, [sig]);

  // Pointer over the slide, -0.5…0.5 (y up), at most once a frame.
  useEffect(() => {
    let raf = 0;
    let last: PointerEvent | null = null;
    const send = () => {
      raf = 0;
      const el = host.current;
      if (!el || !last) return;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      post({
        type: 'pm-deck:pointer',
        pointer: { x: (last.clientX - r.left) / r.width - 0.5, y: 0.5 - (last.clientY - r.top) / r.height },
      });
    };
    const onMove = (e: PointerEvent) => {
      last = e;
      if (!raf) raf = requestAnimationFrame(send);
    };
    window.addEventListener('pointermove', onMove);
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div ref={host} className="backdrop" aria-hidden style={{ background: props.background }}>
      <iframe
        ref={frame}
        className="backdrop-frame"
        title="Background scene"
        sandbox="allow-scripts"
        srcDoc={doc}
        tabIndex={-1}
        style={{ transform: placed(props) }}
        onLoad={() => {
          post({ type: 'pm-deck:scene', scene: latest.current });
          readyRef.current?.();
        }}
      />
    </div>
  );
}

/** How a scene's code reads the slide's settings (shown in the upload dialog). */
export const SCENE_API_DOC = `<canvas id="c"></canvas>
<script>
  // window.scene = { colorA, colorB, background,   // hex, from the slide
  //   intensity, noise, speed, grain, mouse,        // the panel's sliders
  //   pointer: { x, y },                            // -0.5…0.5, y up
  //   reducedMotion, rgb(hex) → [r, g, b] (0–1) }
  // window.addEventListener('scene', () => …)  fires when settings change
  // CSS: var(--scene-a) var(--scene-b) var(--scene-bg)
  const gl = document.getElementById('c').getContext('webgl');
  …
</script>`;

/**
 * A ready prompt for the PM's own AI (Claude, ChatGPT, any agent): the scene API and the rules the app's
 * own scene builder follows (AiService.scene), with this slide's colors, so the HTML it writes pastes in as is.
 */
export function scenePrompt(
  colors: { colorA: string; colorB: string; background: string },
  idea = '',
): string {
  const want = idea.trim() || '[Describe your background here, e.g. "slow liquid gold silk waves with a soft glow"]';
  return `Write an animated background scene for a pitch-deck slide, as ONE self-contained HTML document.

What I want:
${want}

Look and feel
- A premium, designed background (think Stripe, Linear or Apple keynote backdrops): the effect must clearly read at
  default settings, with real depth, light and color variation, not a flat wash.
- It sits behind the slide's text: keep motion slow and smooth, no fine high-contrast detail, no flashing, and keep a
  darker or quieter base so the text stays readable. The base color should match scene.background closely.
- On light pages (scene.background is light): adding light or glow onto white shows nothing and pale tints look chalky.
  Build depth there with white sheen highlights, the deep color in folds and shadows, and saturated (not gray) shading.
- Prefer a full-screen <canvas> with a WebGL fragment shader; use 2D canvas or CSS only when that clearly suits the idea better.

Where it runs
The app runs the page in a sandboxed iframe (no access to anything else) and, before your code runs, provides:
  window.scene = { colorA, colorB, background,           // hex strings: the slide's two scene colors and page background
                   intensity, noise, speed, grain, mouse, // numbers 0..1 from sliders (defaults ~0.5)
                   pointer: { x, y },                     // pointer over the slide, -0.5..0.5, y up
                   reducedMotion,                         // true = draw one still frame, no animation
                   rgb(hex) }                             // -> [r, g, b] in 0..1, for shader uniforms
  window.addEventListener('scene', ...)                   // fires when any of those settings change
  CSS variables --scene-a, --scene-b, --scene-bg on <html>
  html, body and canvas are already full size with no margin; canvas is display:block.

Rules
- Read colors and sliders from window.scene EVERY frame (they change live): never hard-code the palette. Map speed to
  animation speed (0 = nearly frozen, 1 = lively), intensity to contrast/brightness, noise to the amount of
  distortion/detail, grain to film grain, mouse to how much the pointer bends the scene (0 = not at all).
- So I can also open the file on its own to try it, start with a fallback when window.scene is missing:
  colorA ${colors.colorA}, colorB ${colors.colorB}, background ${colors.background}, sliders 0.5, pointer {x:0,y:0},
  reducedMotion false, and your own hex -> [r, g, b] helper.
- No external files, fonts, images, CDNs, imports or network requests. Everything inline.
- Size the canvas to innerWidth/innerHeight times min(devicePixelRatio, 1.5); handle resize.
- requestAnimationFrame loop; skip work while document.hidden; if scene.reducedMotion draw a single frame.
- If WebGL is unavailable, fall back to a CSS gradient of var(--scene-bg), var(--scene-a), var(--scene-b) on body.
- Keep it small (ideally under 20 KB, at most 500 KB). Plain JavaScript, no frameworks. No alert/prompt, no forms, no links.

Answer with the HTML document only, no explanation. The very first line must be
<!-- name: <2-4 word scene name> -->`;
}
