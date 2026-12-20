'use client';

import { useEffect, useRef, useState } from 'react';
import type { ScenePreset } from '@pm-deck/shared';
import { placed, stillBackground } from './scenes';
import { CustomBackdrop } from './CustomBackdrop';

/**
 * Immersive backgrounds, drawn behind the active slide.
 *
 * Every preset is one full-screen shader (one draw call); only the chosen preset's code is
 * compiled. aurora / silk / mesh are soft color fields; drift (motion-blurred hills), arc (a
 * ray-marched fluted chrome arch) and halo (a glowing tilted ring) are the cinematic ones.
 *
 * The AI and the editor only pick a preset and its settings (grain, noise, speed,
 * intensity, mouse); nobody writes shader code per deck. Everything is drawn in code,
 * no image or video files, so the offline client download keeps working.
 *
 * Safety for live pitches: capped pixel ratio (lowered automatically when frames run
 * slow), paused when the tab is hidden, a still frame for reduced motion, CSS fallback
 * without WebGL.
 */

export interface BackdropProps {
  preset: ScenePreset;
  noise: number;
  speed: number;
  intensity: number;
  grain: number;
  /** Pointer response, 0–1 (0.5 = default). */
  mouse?: number;
  colorA: string;
  colorB: string;
  background: string;
  /** Scene placement: center offset (fraction of the slide, y down) and size (1 = as designed). */
  x?: number;
  y?: number;
  zoom?: number;
  /** preset 'custom': the deck's custom scene id and its HTML (run in a sandboxed iframe). */
  custom?: string;
  html?: string;
}

type Engine = { update: (p: BackdropProps) => void; dispose: () => void };

/** Static stand-in for thumbnails: a CSS picture of the scene, no WebGL. */
function StillBackdrop(props: BackdropProps) {
  return (
    <div className="backdrop" aria-hidden style={{ background: props.background }}>
      <div
        className="backdrop-still"
        style={{ background: stillBackground(props.preset, props), transform: placed(props) }}
      />
    </div>
  );
}

export function ImmersiveBackdrop({
  still,
  onReady,
  ...props
}: BackdropProps & {
  still?: boolean;
  /** Called once the live scene has drawn its first frame (or fell back to the CSS still). */
  onReady?: () => void;
}) {
  if (still) return <StillBackdrop {...props} />;
  if (props.preset === 'custom' && props.html) return <CustomBackdrop {...props} html={props.html} onReady={onReady} />;
  return <LiveBackdrop {...props} onReady={onReady} />;
}

function LiveBackdrop({ onReady, ...props }: BackdropProps & { onReady?: () => void }) {
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [fallback, setFallback] = useState(false);
  // A new engine (shader program) per preset.
  const kind = props.preset;

  useEffect(() => {
    let cancelled = false;
    setFallback(false);
    (async () => {
      const el = host.current;
      if (!el) return;
      try {
        const p = latest.current;
        const e = await createShader(el, p);
        if (cancelled) e.dispose();
        else {
          engine.current = e;
          readyRef.current?.();
        }
      } catch {
        if (!cancelled) {
          setFallback(true);
          readyRef.current?.();
        }
      }
    })();
    return () => {
      cancelled = true;
      engine.current?.dispose();
      engine.current = null;
    };
  }, [kind]);

  useEffect(() => {
    engine.current?.update(props);
  });

  return (
    <div ref={host} className="backdrop" aria-hidden style={{ background: props.background }}>
      {fallback && (
        <div
          className="backdrop-still"
          style={{ background: stillBackground(props.preset, props), transform: placed(props) }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

type Three = typeof import('three');

/** Render loop: paused on hidden tabs; one still frame for reduced motion. `dt` is real time. */
function loop(frame: (dt: number) => void) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0;
  let last = performance.now();
  const tick = () => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!document.hidden) frame(reduced ? 0 : dt);
    if (!reduced) raf = requestAnimationFrame(tick);
  };
  tick();
  return { reduced, stop: () => cancelAnimationFrame(raf) };
}

/** Pointer position over the element, -0.5…0.5 on both axes (y up). */
function pointer(el: HTMLElement) {
  const state = { x: 0, y: 0, inside: false };
  const onMove = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    state.x = (e.clientX - r.left) / r.width - 0.5;
    state.y = 0.5 - (e.clientY - r.top) / r.height;
    state.inside = Math.abs(state.x) <= 0.5 && Math.abs(state.y) <= 0.5;
  };
  window.addEventListener('pointermove', onMove);
  return { state, dispose: () => window.removeEventListener('pointermove', onMove) };
}

const MAX_RATIO = 1.5;

/** Lower the pixel ratio step by step while frames keep running slow (under ~40 fps). */
function adaptiveRatio(renderer: InstanceType<Three['WebGLRenderer']>, start: number, onChange: () => void) {
  let ratio = start;
  let frames = 0;
  let time = 0;
  renderer.setPixelRatio(ratio);
  return (dt: number) => {
    if (dt <= 0) return;
    frames++;
    time += dt;
    if (frames < 45) return;
    const slow = time / frames > 1 / 40;
    frames = 0;
    time = 0;
    if (slow && ratio > 0.75) {
      ratio = Math.max(0.75, ratio * 0.8);
      renderer.setPixelRatio(ratio);
      onChange();
    }
  };
}

const NOISE_GLSL = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // Sin-free hash for per-pixel grain (the sin hash shows patterns at pixel-sized coordinates).
  float grainHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = r * p * 2.03; a *= 0.5; }
    return v;
  }
`;

// ---------------------------------------------------------------------------
// Full-screen shader presets
// ---------------------------------------------------------------------------

type ShaderPreset = 'aurora' | 'silk' | 'mesh' | 'drift' | 'halo';

const SCENE_GLSL: Record<ShaderPreset, string> = {
  // Domain-warped smoke: soft ribbons of light.
  aurora: /* glsl */ `
    vec3 scene(vec2 uv, float t) {
      vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0) * 1.5 + uMouse * 0.15;
      float warp = 1.2 + uNoise * 3.0;
      vec2 q = vec2(fbm(p + t * 0.05), fbm(p + vec2(5.2, 1.3) - t * 0.04));
      vec2 r = vec2(fbm(p + q * warp + vec2(1.7, 9.2) + t * 0.07), fbm(p + q * warp + vec2(8.3, 2.8) - t * 0.06));
      float f = fbm(p + r * warp);
      float band = smoothstep(0.3, 0.9, f);
      vec3 col = mix(uBg, uColA, band * uIntensity);
      float L = pageLight();
      float deep = smoothstep(0.6, 1.15, length(r) + f * 0.3);
      col = mix(col, uColB, deep * 0.7 * uIntensity);
      // Light pages: pearly ribbons, white light on the crests and the deep tone in the folds.
      col = mix(col, uColB, L * smoothstep(0.42, 0.7, f) * smoothstep(0.95, 0.7, f) * 0.35 * uIntensity);
      col = mix(col, vec3(1.0), L * smoothstep(0.66, 0.9, f) * (1.0 - deep) * 0.8 * uIntensity);
      col = mix(col, uColB * 0.85, L * smoothstep(0.85, 1.3, length(r) + f * 0.3) * 0.4 * uIntensity);
      return col;
    }`,

  // Folded silk: a lit height field with deep soft folds and satin highlights.
  silk: /* glsl */ `
    float smoothN(vec2 p) { return noise(p) * 0.65 + noise(p * 2.1 + 3.7) * 0.35; }
    float silkH(vec2 p, float t) {
      float w = smoothN(p * 0.28 + vec2(t * 0.03, -t * 0.02)) * (1.2 + uNoise * 2.6);
      float a = sin(p.x * 1.1 + p.y * 0.55 + w * 2.2 + t * 0.16);
      float b = sin(p.x * 0.45 - p.y * 0.3 + w * 1.4 - t * 0.1);
      return (a * 0.75 + b * 0.25) * 0.5 + 0.5;
    }
    vec3 scene(vec2 uv, float t) {
      vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0) * 3.2 + uMouse * 0.3;
      float e = 0.03;
      float h0 = silkH(p, t);
      float hx = silkH(p + vec2(e, 0.0), t);
      float hy = silkH(p + vec2(0.0, e), t);
      vec3 n = normalize(vec3((h0 - hx) / e * 2.2, (h0 - hy) / e * 2.2, 1.0));
      vec3 L = normalize(vec3(-0.6, 0.55, 0.6));
      float diff = clamp(dot(n, L), 0.0, 1.0);
      float spec = pow(clamp(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 14.0);
      float light = smoothstep(0.35, 1.0, diff);
      vec3 col = mix(uBg, uColA, uIntensity * (0.15 + 0.85 * light) * (0.5 + 0.5 * h0));
      col = mix(col, uColB, spec * 0.85 * uIntensity);
      // Light pages: satin in daylight: the color lives in the shaded folds, the lit sides go pearly
      // white with a crisp sheen, so the cloth has real volume instead of tinted patches.
      vec3 cloth = mix(uColA, uColB, smoothstep(0.75, 0.2, diff) * (0.55 + 0.45 * (1.0 - h0)));
      cloth = mix(cloth, vec3(1.0), smoothstep(0.55, 1.0, diff) * 0.8);
      cloth = mix(cloth, vec3(1.0), spec * 0.9);
      vec3 day = mix(uBg, cloth, uIntensity * (0.35 + 0.65 * smoothstep(0.1, 0.9, 1.0 - h0 * 0.6)));
      return mix(col, day, pageLight());
    }`,

  // Mesh gradient: large soft color fields drifting slowly, one follows the pointer.
  mesh: /* glsl */ `
    vec3 scene(vec2 uv, float t) {
      float a = uRes.x / uRes.y;
      vec2 p = uv * vec2(a, 1.0);
      p += (vec2(fbm(uv * 2.0 + t * 0.05), fbm(uv * 2.0 - t * 0.05 + 4.0)) - 0.5) * uNoise * 0.9;
      vec2 c1 = vec2(a * (0.22 + 0.12 * sin(t * 0.21)), 0.28 + 0.14 * cos(t * 0.17));
      vec2 c2 = vec2(a * (0.78 + 0.1 * cos(t * 0.19)), 0.72 + 0.12 * sin(t * 0.23));
      vec2 c3 = vec2(a * (0.55 + 0.18 * sin(t * 0.13 + 2.0)), 0.18 + 0.1 * sin(t * 0.29));
      vec2 c4 = vec2(a * (0.5 + uMouse.x), 0.5 + uMouse.y);
      float L = pageLight();
      float k = uIntensity * (1.0 + 0.45 * L);              // color reads weaker on a white page
      vec3 col = uBg;
      col = mix(col, uColA, min(1.0, smoothstep(0.85 + 0.2 * L, 0.0, length(p - c1)) * 0.9 * k));
      col = mix(col, uColB, min(1.0, smoothstep(0.7 + 0.15 * L, 0.0, length(p - c2)) * 0.75 * k));
      col = mix(col, mix(uColA, uColB, 0.5), min(1.0, smoothstep(0.6, 0.0, length(p - c3)) * 0.6 * k));
      col = mix(col, uColA, smoothstep(0.45, 0.0, length(p - c4)) * 0.35 * uIntensity);
      // Light pages: the fields get a luminous core and a soft deeper rim, like light through glass.
      vec2 c5 = vec2(a * (0.38 + 0.16 * cos(t * 0.15 + 1.0)), 0.62 + 0.12 * sin(t * 0.2));
      col = mix(col, uColB * 0.9, L * smoothstep(0.32, 0.0, length(p - c2 - vec2(0.06, -0.05))) * 0.45 * uIntensity);
      col = mix(col, vec3(1.0), L * smoothstep(0.42, 0.0, length(p - c5)) * 0.7);
      col = mix(col, vec3(1.0), L * smoothstep(0.3, 0.0, length(p - c1 + vec2(0.08, -0.06))) * 0.45 * uIntensity);
      return col;
    }`,

  // Drift: layered hills seen through a long-exposure motion blur, with wind blowing across them —
  // gusts roll through in waves, bend the light streaks and sweep shimmering bands over the slopes
  // like wind over a field. The Wind slider (uNoise) sets how strong the gusts are.
  drift: /* glsl */ `
    vec3 scene(vec2 uv, float t) {
      float a = uRes.x / uRes.y;
      vec2 p = vec2((uv.x - 0.5) * a, uv.y) + uMouse * vec2(0.06, 0.03);
      // Streak space: tilted with the hills, stretched along the motion.
      float ang = -0.22;
      vec2 q = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * p;
      float flow = t * 0.05;
      float wind = 0.35 + uNoise * 1.3;
      // Gusts: broad bands of stronger wind travelling across the frame, rising and falling.
      float gust = smoothstep(0.3, 0.8, fbm(vec2(q.x * 0.55 - t * 0.32, q.y * 1.3 + t * 0.04)));
      float push = gust * wind;
      // Light streaks: race faster and bend where a gust passes.
      float streakA = fbm(vec2(q.x * 0.22 - flow * 2.4 - push * 0.7, q.y * 7.0 + push * 0.25));
      float streakB = fbm(vec2(q.x * 0.5 - flow * 4.2 - push * 1.4, q.y * 26.0 + 3.0 + push * 0.9));
      vec3 haze = uColB;
      vec3 body = uColA;
      float L = pageLight();
      // Sky: bright haze over the horizon, settling into the page color at the top.
      vec3 col = mix(uBg, haze, smoothstep(1.15, 0.55, uv.y) * 0.7);
      col = mix(col, mix(haze, vec3(1.0), 0.25), exp(-abs(uv.y - 0.72) * 9.0) * 0.2 * uIntensity);
      col += haze * (streakB - 0.5) * 0.12 * push * smoothstep(0.5, 0.9, uv.y);   // wind in the haze
      for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float depth = fi / 3.0;
        float base = 0.66 - fi * 0.15;
        float ridge = base + q.x * (0.12 + fi * 0.05)
          + (fbm(vec2(q.x * (0.7 + fi * 0.35) - flow * (0.8 + fi * 0.9) + fi * 7.3, fi * 1.7)) - 0.5) * 0.22;
        ridge += sin(q.x * (6.0 + fi * 3.0) - t * (0.9 + fi * 0.3) + fi * 2.1) * 0.006 * push * (0.4 + depth); // crest sways
        float blur = (0.035 + fi * 0.012) * (0.55 + push * 0.6);  // nearer hills, stronger gusts: more blur
        float m = smoothstep(ridge + blur, ridge - blur, q.y);
        // Atmospheric perspective: far hills dissolve into the haze, near ones are deep and rich.
        vec3 c = mix(mix(haze, body, 0.35), mix(mix(body, uBg, 0.35) * 0.8, mix(body, haze, 0.55), L), depth);
        float slope = smoothstep(ridge, ridge - 0.4, q.y);
        c = mix(c * mix(1.0, 0.6, slope), mix(c, haze * 0.92, slope * 0.55), L);  // shade down the slope (light pages: into color, not gray)
        c += haze * exp(-abs(q.y - ridge + blur * 0.5) * 30.0) * (0.35 - depth * 0.2) * (0.8 + gust * 0.5); // light on the crest
        c += haze * (streakB - 0.45) * (0.25 + depth * 0.35);                     // speed lines
        // Wind over the field: shimmering bands sweeping across the slope.
        vec2 g = vec2(q.x * (2.0 + depth * 2.0), (q.y - ridge) * 9.0);
        float wave = 0.5 + 0.5 * sin(g.x * 4.0 - g.y * 0.6 - t * 1.6 + fbm(g + vec2(-t * 0.3, 0.0)) * 5.0);
        c += haze * pow(wave, 3.0) * push * 0.16 * (0.3 + depth * 0.7) * smoothstep(ridge + 0.02, ridge - 0.12, q.y);
        col = mix(col, c, m);
      }
      col *= mix(0.88 + 0.24 * streakA, 1.0, L * 0.5);
      col = mix(col, vec3(1.0), L * pow(streakA, 3.0) * 0.35);                    // light pages: white glare in the streaks
      return mix(uBg, col, clamp(0.35 + uIntensity * 0.9, 0.0, 1.0));
    }`,

  // Halo: a thin glowing ring, tilted in space, with motion echoes and a glint travelling around it;
  // soft sweeps of light cross the frame like a long exposure.
  halo: /* glsl */ `
    // Smooth, low-frequency bend of the ring (no fine detail, so it stays a soft organic loop).
    float ringWarp(vec2 dir, float th, float t) {
      return (noise(dir * 1.1 + vec2(t * 0.05, -t * 0.03)) - 0.5) * 0.8
        + sin(th * 2.0 + t * 0.18) * 0.06 + sin(th * 3.0 - t * 0.13) * 0.04;
    }
    vec3 scene(vec2 uv, float t) {
      float a = uRes.x / uRes.y;
      vec2 p = (uv - 0.5) * vec2(a, 1.0) + uMouse * 0.05;
      float L = pageLight();
      vec3 hi = mix(vec3(1.0), uColB * 0.55, L);             // glints: white on dark pages, deep on light ones
      // Light sweeps: long anisotropic streaks on a diagonal.
      float sa = 0.62;
      vec2 sq = mat2(cos(sa), sin(sa), -sin(sa), cos(sa)) * p;
      float sweep = fbm(vec2(sq.x * 0.25 - t * 0.04, sq.y * 4.0));
      vec3 col = mix(uBg, uColA, smoothstep(0.35, 0.95, sweep) * 0.55 * uIntensity);
      col = mix(col, uColB, smoothstep(0.62, 1.0, sweep) * 0.35 * uIntensity);
      // The ring: an ellipse tilted in space.
      float tilt = -0.32 + 0.05 * sin(t * 0.11);
      vec2 r = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * (p - vec2(0.18, -0.02));
      float squash = 2.6 + 0.4 * sin(t * 0.07);
      vec2 e = vec2(r.x, r.y * squash);
      float R = 0.42;
      float th = atan(e.y, e.x);
      float front = 0.5 + 0.5 * sin(th);                     // near side is brighter and thicker
      vec2 dir = vec2(cos(th), sin(th));
      for (int i = 0; i < 6; i++) {
        float fi = float(i);
        // Distortion (uNoise): the ring bends into a slowly morphing organic loop. Noise sampled on the
        // unit circle keeps it seamless; each echo lags a little, so the trails fan out as it morphs.
        float lag = t - fi * 0.6;
        float warp = ringWarp(dir, th, lag);
        float rr = R * (1.0 + warp * uNoise) * (1.0 + fi * 0.018);
        float d = abs(length(e) - rr) / squash;
        float w = (0.0018 + 0.0022 * front) * (1.0 + fi * 0.8) * (1.0 + L * 1.4);  // a bolder line on light pages
        float ring = exp(-d / w) * (fi == 0.0 ? 1.0 : 0.22 / fi);
        float glint = pow(0.5 + 0.5 * cos(th - t * 0.35 - fi * 0.08), 10.0);
        vec3 rc = mix(uColB, hi, glint * 0.85 + front * 0.15);
        col = mix(col, rc, clamp(ring * (0.35 + 0.65 * front) * (0.5 + 0.5 * uIntensity) * (0.6 + glint), 0.0, 1.0));
      }
      // Soft bloom around the ring.
      float w0 = ringWarp(dir, th, t);
      float d0 = abs(length(e) - R * (1.0 + w0 * uNoise)) / squash;
      col += uColB * exp(-d0 * 18.0) * 0.12 * uIntensity * (1.0 - L);
      // Light pages: adding light to white shows nothing: a colored aura and a white lit band instead.
      col = mix(col, uColA, L * exp(-d0 * 5.0) * 0.6 * uIntensity);
      col = mix(col, uColB, L * exp(-d0 * 16.0) * 0.35 * uIntensity * (0.5 + 0.5 * front));
      return col;
    }`,
};

function shaderSource(preset: ShaderPreset) {
  return /* glsl */ `
    precision highp float;
    varying vec2 vUv;
    uniform float uTime;
    uniform vec2 uRes;
    uniform vec2 uMouse;
    uniform vec3 uColA;
    uniform vec3 uColB;
    uniform vec3 uBg;
    uniform float uNoise;
    uniform float uIntensity;
    uniform float uGrain;
    uniform vec2 uOffset;
    uniform float uZoom;
    ${NOISE_GLSL}
    // 1 on light pages (the theme's light tone), 0 on dark ones: presets add a daylight look there.
    float pageLight() { return step(0.36, dot(uBg, vec3(0.2126, 0.7152, 0.0722))); }
    ${SCENE_GLSL[preset]}
    void main() {
      // Placement: the PM moved / resized the scene (the vignette moves with it).
      vec2 uv = (vUv - 0.5 - uOffset) / uZoom + 0.5;
      vec3 col = scene(uv, uTime);
      col = mix(uBg, col, smoothstep(1.3, 0.3, length(uv - 0.5)));
      col += (grainHash(gl_FragCoord.xy + fract(uTime * 7.0) * 97.0) - 0.5) * uGrain * 0.06;
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }
  `;
}

const FULLSCREEN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

async function createShader(el: HTMLElement, initial: BackdropProps): Promise<Engine> {
  const THREE = await import('three');
  const preset = (initial.preset in SCENE_GLSL ? initial.preset : 'aurora') as ShaderPreset;
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });

  const uniforms = {
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uMouse: { value: new THREE.Vector2() },
    uColA: { value: new THREE.Color() },
    uColB: { value: new THREE.Color() },
    uBg: { value: new THREE.Color() },
    uNoise: { value: 0.4 },
    uIntensity: { value: 0.8 },
    uGrain: { value: 0.3 },
    uOffset: { value: new THREE.Vector2() },
    uZoom: { value: 1 },
  };
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();
  const material = new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: shaderSource(preset),
    uniforms,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  scene.add(mesh);

  const resize = () => {
    const { width, height } = el.getBoundingClientRect();
    renderer.setSize(width, height, false);
    uniforms.uRes.value.set(width, height);
  };
  // Ray-marching costs far more per pixel: start it at a lower resolution.
  const start = Math.min(window.devicePixelRatio || 1, MAX_RATIO);
  const adapt = adaptiveRatio(renderer, start, resize);
  const ro = new ResizeObserver(resize);
  ro.observe(el);
  resize();

  let props = initial;
  const ptr = pointer(el);
  const target = new THREE.Vector2();
  const render = () => renderer.render(scene, camera);
  const apply = (p: BackdropProps) => {
    props = p;
    uniforms.uColA.value.set(p.colorA);
    uniforms.uColB.value.set(p.colorB);
    uniforms.uBg.value.set(p.background);
    uniforms.uNoise.value = p.noise;
    uniforms.uIntensity.value = p.intensity;
    uniforms.uGrain.value = p.grain;
    uniforms.uOffset.value.set(p.x ?? 0, -(p.y ?? 0));
    uniforms.uZoom.value = Math.max(0.2, p.zoom ?? 1);
  };
  apply(initial);
  // Start a little way into the animation so a still frame already looks composed.
  uniforms.uTime.value = 6;

  // Compile off the main thread where the browser can (no stall mid-transition), draw the first
  // frame, and only then show the canvas: an empty WebGL canvas is black.
  await renderer.compileAsync(scene, camera).catch(() => undefined);
  render();
  el.appendChild(renderer.domElement);

  const l = loop((dt) => {
    uniforms.uTime.value += dt * props.speed;
    const k = (props.mouse ?? 0.5) * 2;
    target.set(ptr.state.x * k, ptr.state.y * k);
    uniforms.uMouse.value.lerp(target, 0.04);
    render();
    adapt(dt);
  });

  return {
    update: (p) => {
      apply(p);
      if (l.reduced) render();
    },
    dispose: () => {
      l.stop();
      ro.disconnect();
      ptr.dispose();
      material.dispose();
      mesh.geometry.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
