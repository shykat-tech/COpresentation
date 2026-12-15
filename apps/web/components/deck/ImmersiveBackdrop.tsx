'use client';

import { useEffect, useRef, useState } from 'react';
import type { SceneForm, ScenePreset } from '@pm-deck/shared';
import { stillBackground } from './scenes';

/**
 * Immersive backgrounds, drawn behind the active slide.
 *
 *  - aurora / silk / mesh / contours: full-screen shaders (one draw call)
 *  - chrome: a ray-marched full-screen shader (merging metal blobs)
 *  - particles: GPU particles that stream, or gather into the client logo / name
 *  - fluid: a small fluid simulation stirred by the pointer and two slow emitters
 *
 * The AI and the editor only pick a preset and its settings (grain, noise, speed,
 * intensity, form); nobody writes shader code per deck. Everything is drawn in code,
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
  /** Particles: what to draw. */
  form?: SceneForm;
  /** Client logo URL, for the particles "logo" form. */
  logo?: string;
  /** Client name, for the particles "name" form (and when the logo can't be read). */
  label?: string;
}

type Engine = { update: (p: BackdropProps) => void; dispose: () => void };

/** Static stand-in for thumbnails: a CSS picture of the scene, no WebGL. */
function StillBackdrop(props: BackdropProps) {
  return <div className="backdrop" aria-hidden style={{ background: stillBackground(props.preset, props) }} />;
}

export function ImmersiveBackdrop({ still, ...props }: BackdropProps & { still?: boolean }) {
  return still ? <StillBackdrop {...props} /> : <LiveBackdrop {...props} />;
}

function LiveBackdrop(props: BackdropProps) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [fallback, setFallback] = useState(false);
  // A new engine per preset; particles also rebuild when what they draw changes.
  const kind =
    props.preset === 'particles'
      ? `particles|${props.form ?? 'flow'}|${props.logo ?? ''}|${props.label ?? ''}`
      : props.preset;

  useEffect(() => {
    let cancelled = false;
    setFallback(false);
    (async () => {
      const el = host.current;
      if (!el) return;
      try {
        const p = latest.current;
        const e =
          p.preset === 'particles'
            ? await createParticles(el, p)
            : p.preset === 'fluid'
              ? await createFluid(el, p)
              : await createShader(el, p);
        if (cancelled) e.dispose();
        else engine.current = e;
      } catch {
        if (!cancelled) setFallback(true);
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
    <div
      ref={host}
      className="backdrop"
      aria-hidden
      style={fallback ? { background: stillBackground(props.preset, props) } : undefined}
    />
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

function luma(hex: string) {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

const NOISE_GLSL = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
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

const SNOISE3 = /* glsl */ `
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod289(i);
    vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }
`;

// ---------------------------------------------------------------------------
// Full-screen shader presets: aurora, silk, mesh, contours, chrome
// ---------------------------------------------------------------------------

type ShaderPreset = 'aurora' | 'silk' | 'mesh' | 'contours' | 'halftone' | 'beams' | 'chrome' | 'glass' | 'terrain';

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
      col = mix(col, uColB, smoothstep(0.6, 1.15, length(r) + f * 0.3) * 0.7 * uIntensity);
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
      return col;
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
      vec3 col = uBg;
      col = mix(col, uColA, smoothstep(0.85, 0.0, length(p - c1)) * 0.9 * uIntensity);
      col = mix(col, uColB, smoothstep(0.7, 0.0, length(p - c2)) * 0.75 * uIntensity);
      col = mix(col, mix(uColA, uColB, 0.5), smoothstep(0.6, 0.0, length(p - c3)) * 0.6 * uIntensity);
      col = mix(col, uColA, smoothstep(0.45, 0.0, length(p - c4)) * 0.35 * uIntensity);
      return col;
    }`,

  // Topographic contours: iso-lines of a slowly warping height field; every fifth line is an index line.
  // The pointer raises a soft hill the lines flow around.
  contours: /* glsl */ `
    vec3 scene(vec2 uv, float t) {
      float a = uRes.x / uRes.y;
      vec2 p = (uv - 0.5) * vec2(a, 1.0) * 2.2;
      vec2 m = uMouse * vec2(a, 1.0) * 2.2;
      vec2 w = vec2(fbm(p * 0.5 + t * 0.012), fbm(p * 0.5 + vec2(3.1, 7.7) - t * 0.01));
      float h = fbm(p * 0.6 + w * (0.6 + uNoise * 1.8) + vec2(t * 0.02, -t * 0.015));
      h += 0.22 * exp(-dot(p - m, p - m) * 1.4);
      float v = h * 22.0;
      float fw = max(fwidth(v), 1e-4);
      float d = abs(fract(v + 0.5) - 0.5);
      float line = 1.0 - smoothstep(0.0, fw * 1.1, d);
      float major = step(mod(floor(v + 0.5), 5.0), 0.5);
      float lineMajor = (1.0 - smoothstep(0.0, fw * 1.9, d)) * major;
      vec3 col = mix(uBg, uColA, smoothstep(0.25, 0.85, h) * 0.18 * uIntensity);
      col = mix(col, uColA, line * (1.0 - major) * 0.7 * uIntensity);
      col = mix(col, uColB, lineMajor * 0.95 * uIntensity);
      return col;
    }`,

  // Halftone wave: a dot grid whose dots swell as slow waves pass; the pointer inflates nearby dots.
  halftone: /* glsl */ `
    vec3 scene(vec2 uv, float t) {
      float a = uRes.x / uRes.y;
      float n = 34.0;
      vec2 g = uv * vec2(a, 1.0) * n;
      vec2 id = floor(g);
      vec2 f = fract(g) - 0.5;
      vec2 c = (id + 0.5) / n;
      float w = sin(c.x * 3.2 - t * 0.6 + sin(c.y * 2.3 + t * 0.3) * (0.6 + uNoise * 2.0)) * 0.5 + 0.5;
      w *= smoothstep(0.15, 0.85, fbm(c * 1.6 + vec2(t * 0.04, -t * 0.03)) * 1.3);
      vec2 m = uMouse * vec2(a, 1.0) + vec2(a * 0.5, 0.5);
      w = clamp(w + 0.7 * exp(-dot(c - m, c - m) * 24.0), 0.0, 1.0);
      float r = 0.05 + 0.42 * w;
      float d = length(f);
      float aa = fwidth(d) * 1.2;
      float dotMask = 1.0 - smoothstep(r - aa, r + aa, d);
      return mix(uBg, mix(uColA, uColB, w), dotMask * (0.35 + 0.65 * uIntensity));
    }`,

  // Light beams: soft rays from above, drifting through haze.
  beams: /* glsl */ `
    vec3 scene(vec2 uv, float t) {
      float a = uRes.x / uRes.y;
      vec2 src = vec2(0.22 + uMouse.x * 0.35, 1.25);
      vec2 p = (uv - src) * vec2(a, 1.0);
      float ang = atan(p.x, -p.y);
      float d = length(p);
      float rays = pow(noise(vec2(ang * 7.0 + t * 0.12, t * 0.05)), 2.5);
      rays += 0.7 * pow(noise(vec2(ang * 19.0 - t * 0.2, 3.0 + t * 0.03)), 3.5);
      rays *= smoothstep(2.2, 0.3, d);
      float haze = fbm(uv * vec2(a, 1.0) * 2.5 + vec2(t * 0.03, -t * 0.02)) * (0.6 + uNoise * 1.2);
      float light = rays * (0.55 + 0.45 * haze);
      vec3 col = mix(uBg, uColA, clamp(light * 0.9 + haze * 0.1, 0.0, 1.0) * uIntensity);
      col = mix(col, uColB, clamp(pow(light, 2.0) * 0.8 + exp(-d * 2.5) * 0.35, 0.0, 1.0) * uIntensity);
      return col;
    }`,

  // Fluted glass: vertical ribs that bend and frost the soft color fields behind them.
  glass: /* glsl */ `
    vec3 behind(vec2 p, float t) {
      float a = uRes.x / uRes.y;
      vec2 c1 = vec2(a * (0.3 + 0.15 * sin(t * 0.2)), 0.35 + 0.15 * cos(t * 0.17));
      vec2 c2 = vec2(a * (0.72 + 0.12 * cos(t * 0.15)), 0.62 + 0.14 * sin(t * 0.21));
      vec2 c3 = vec2(a * (0.5 + uMouse.x * 0.8), 0.5 + uMouse.y * 0.8);
      vec3 col = uBg;
      col = mix(col, uColA, smoothstep(0.75, 0.0, length(p - c1)) * uIntensity);
      col = mix(col, uColB, smoothstep(0.6, 0.0, length(p - c2)) * 0.85 * uIntensity);
      col = mix(col, mix(uColA, uColB, 0.5), smoothstep(0.35, 0.0, length(p - c3)) * 0.6 * uIntensity);
      return col;
    }
    vec3 scene(vec2 uv, float t) {
      float a = uRes.x / uRes.y;
      vec2 p = uv * vec2(a, 1.0);
      float ribs = 26.0;
      float fx = fract(p.x * ribs / a * 0.62);
      float bend = (fx - 0.5) * (0.06 + uNoise * 0.12);
      vec3 col = vec3(0.0);
      for (int i = 0; i < 4; i++) {
        float o = (float(i) - 1.5) * 0.008;
        col += behind(p + vec2(bend + o, o * 0.6), t);
      }
      col *= 0.25;
      float edge = smoothstep(0.42, 0.5, abs(fx - 0.5));
      float shine = smoothstep(0.0, 0.15, fx) * smoothstep(0.4, 0.15, fx);
      col += vec3(1.0) * (shine * 0.05 + edge * 0.03) * (0.4 + uIntensity);
      return col;
    }`,

  // Terrain: a slow fly-over of a wireframe landscape, ray-marched, fading into the page color.
  terrain: /* glsl */ `
    float height(vec2 q) { return fbm(q * 0.32) * (1.4 + uNoise * 1.8) - 0.4; }
    vec3 scene(vec2 uv, float t) {
      float a = uRes.x / uRes.y;
      vec2 sp = (uv - 0.5) * vec2(a, 1.0);
      vec3 ro = vec3(0.31 + uMouse.x * 1.5, 1.7 + uMouse.y * 0.4, t * 0.35);
      vec3 rd = normalize(vec3(sp.x, sp.y - 0.28, 1.0));
      float dist = 0.1;
      bool hit = false;
      vec3 p;
      for (int i = 0; i < 80; i++) {
        p = ro + rd * dist;
        float h = p.y - height(p.xz);
        if (h < 0.004 * dist) { hit = true; break; }
        dist += max(0.02, h * 0.45);
        if (dist > 24.0) break;
      }
      vec3 sky = mix(uBg, uColA, smoothstep(0.1, -0.3, sp.y - 0.05) * 0.25 * uIntensity);
      if (!hit) return sky;
      vec2 g = p.xz * 1.6;
      vec2 fw = fwidth(g);
      vec2 l = abs(fract(g - 0.5) - 0.5) / max(fw, 1e-4);
      float line = 1.0 - min(min(l.x, l.y), 1.0);
      float fog = smoothstep(24.0, 4.0, dist);
      float hgt = smoothstep(-0.4, 1.4, p.y);
      vec3 lineCol = mix(uColA, uColB, hgt);
      vec3 col = mix(uBg, uColA, 0.12 * uIntensity * fog);
      col = mix(col, lineCol, line * fog * (0.4 + 0.6 * uIntensity));
      return mix(sky, col, fog);
    }`,

  // Liquid chrome: ray-marched metaballs, smooth-merged, reflecting a soft studio light box.
  chrome: /* glsl */ `
    float smin(float a, float b, float k) {
      float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
      return mix(b, a, h) - k * h * (1.0 - h);
    }
    vec3 mouseP() { return vec3(uMouse * vec2(uRes.x / uRes.y, 1.0) * 3.4, 0.35); }
    float map(vec3 p, float t) {
      float d = 1e5;
      for (int i = 0; i < 5; i++) {
        float fi = float(i);
        vec3 c = vec3(
          0.6 + 0.8 * sin(t * 0.23 * (1.0 + fi * 0.13) + fi * 1.7),
          0.6 * cos(t * 0.19 * (1.0 + fi * 0.11) + fi * 2.3),
          0.35 * sin(t * 0.17 + fi * 0.9));
        float r = 0.34 + 0.12 * sin(fi * 1.3 + t * 0.21);
        d = smin(d, length(p - c) - r, 0.45);
      }
      d = smin(d, length(p - mouseP()) - 0.16, 0.5);
      d += sin(p.x * 4.0 + t * 0.7) * sin(p.y * 3.6 - t * 0.5) * sin(p.z * 4.2 + t * 0.6) * 0.045 * uNoise;
      return d;
    }
    vec3 env(vec3 r) {
      vec3 c = mix(uBg * 0.7, uColA, smoothstep(-1.0, 0.1, r.y) * 0.8);
      c = mix(c, uColB, smoothstep(0.0, 0.9, r.y));
      float top = smoothstep(0.7, 0.92, r.y) * (0.65 + 0.35 * sin(r.x * 3.0));
      float side = smoothstep(0.82, 0.97, r.x) * smoothstep(-0.4, 0.4, r.y);
      float rim = smoothstep(0.9, 0.99, -r.x) * 0.5;
      return c + vec3(1.0) * (top * 0.95 + side * 0.7 + rim);
    }
    vec3 scene(vec2 uv, float t) {
      float a = uRes.x / uRes.y;
      vec2 sp = (uv - 0.5) * vec2(a, 1.0) * 2.0;
      vec3 ro = vec3(0.0, 0.0, 3.4);
      vec3 rd = normalize(vec3(sp, -1.9));
      vec3 glowC = vec3(0.6, 0.0, 0.0);
      vec3 bg = mix(uBg, uColA, smoothstep(2.2, 0.0, length(sp - glowC.xy)) * 0.22 * uIntensity);
      // Skip rays that miss the blobs' bounding sphere.
      vec3 oc = ro - glowC;
      float b = dot(oc, rd);
      float disc = b * b - (dot(oc, oc) - 2.6 * 2.6);
      if (disc < 0.0) return bg;
      float dist = max(0.0, -b - sqrt(disc));
      float minD = 1e5;
      bool hit = false;
      for (int i = 0; i < 64; i++) {
        float d = map(ro + rd * dist, t);
        minD = min(minD, d);
        if (d < 0.0015) { hit = true; break; }
        dist += d * 0.9;
        if (dist > 7.0) break;
      }
      if (!hit) return mix(bg, uColB * 0.6 + uBg * 0.4, smoothstep(0.03, 0.0, minD) * 0.5);
      vec3 p = ro + rd * dist;
      vec2 k = vec2(1.0, -1.0) * 0.0015;
      vec3 n = normalize(k.xyy * map(p + k.xyy, t) + k.yyx * map(p + k.yyx, t) + k.yxy * map(p + k.yxy, t) + k.xxx * map(p + k.xxx, t));
      vec3 r = reflect(rd, n);
      float fres = pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
      vec3 col = env(r);
      col = mix(col, col * (uColB * 1.4 + 0.2), 0.45 * uIntensity);
      col += fres * uColB * 0.6 * uIntensity;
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
    ${NOISE_GLSL}
    ${SCENE_GLSL[preset]}
    void main() {
      vec3 col = scene(vUv, uTime);
      col = mix(uBg, col, smoothstep(1.3, 0.3, length(vUv - 0.5)));
      col += (hash(vUv * uRes + fract(uTime * 7.0)) - 0.5) * uGrain * 0.06;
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
  el.appendChild(renderer.domElement);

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
  const start = Math.min(window.devicePixelRatio || 1, preset === 'chrome' || preset === 'terrain' ? 1 : MAX_RATIO);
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
  };
  apply(initial);
  // Start a little way into the animation so a still frame already looks composed.
  uniforms.uTime.value = 6;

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

// ---------------------------------------------------------------------------
// Particles: streams that flow across the slide, or gather into the logo / name
// ---------------------------------------------------------------------------

const PARTICLE_VERTEX = /* glsl */ `
  attribute vec4 aSeed;
  attribute vec2 aTarget;
  attribute float aOnTarget;
  uniform float uTime;
  uniform float uAspect;
  uniform float uNoise;
  uniform float uForm;
  uniform float uPixel;
  uniform vec2 uMouse;
  uniform float uMouseAmt;
  varying float vAlpha;
  varying float vMix;
  ${SNOISE3}
  void main() {
    // Flow: particles stream left to right on wavy lanes and wrap around.
    float W = uAspect * 2.0 + 0.4;
    float x = mod(aSeed.x * W + uTime * (0.03 + 0.07 * aSeed.w), W) - W * 0.5;
    // Most particles ride one of a few lanes (visible streams); the rest are loose dust.
    float lane = (floor(aSeed.y * 14.0) + 0.5) / 14.0;
    float onLane = step(0.3, fract(aSeed.y * 37.0));
    float y = (mix(aSeed.y, lane + (fract(aSeed.y * 91.0) - 0.5) * 0.025, onLane) * 2.0 - 1.0) * 1.1;
    vec2 q = vec2(x * 0.9, y * 1.2);
    float n1 = snoise(vec3(q * 0.8, uTime * 0.05 + aSeed.z * 0.2));
    float n2 = snoise(vec3(q * 1.7 + 7.0, uTime * 0.08));
    y += (n1 * 0.35 + n2 * 0.12) * (0.35 + uNoise * 1.3);
    vec2 flow = vec2(x, y);

    // Form: particles assigned to the logo gather there, staggered, with a little shimmer.
    vec2 jitter = vec2(snoise(vec3(aTarget * 5.0, uTime * 0.3)), snoise(vec3(aTarget * 5.0 + 3.0, uTime * 0.3))) * 0.005;
    float k = aOnTarget * smoothstep(0.0, 1.0, clamp(uForm * 1.5 - aSeed.z * 0.5, 0.0, 1.0));
    vec2 pos = mix(flow, aTarget + jitter, k);

    // The pointer pushes particles aside.
    vec2 m = uMouse * vec2(uAspect * 2.0, 2.0);
    vec2 d = pos - m;
    pos += normalize(d + 1e-5) * 0.28 * uMouseAmt * exp(-dot(d, d) * 26.0);

    gl_Position = vec4(pos.x / uAspect, pos.y, 0.0, 1.0);
    gl_PointSize = mix(1.2 + aSeed.w * aSeed.w * 2.6, 1.8, k) * uPixel;
    float edge = smoothstep(W * 0.5, W * 0.5 - 0.25, abs(x));
    vAlpha = mix((0.3 + 0.6 * aSeed.w) * edge * mix(0.55, 1.0, onLane), 0.95, k);
    vMix = mix(aSeed.z, 1.0, k * 0.6);
  }
`;

const PARTICLE_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform vec3 uColA;
  uniform vec3 uColB;
  uniform float uIntensity;
  varying float vAlpha;
  varying float vMix;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    if (r > 0.5) discard;
    float a = smoothstep(0.5, 0.1, r) * vAlpha * (0.35 + 0.65 * uIntensity);
    gl_FragColor = vec4(mix(uColA, uColB, vMix), a);
    #include <colorspace_fragment>
  }
`;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Pixels that belong to the logo or name, as [x, y] pairs in canvas pixels, plus the canvas size. */
async function formMask(form: SceneForm, logo: string | undefined, label: string | undefined, font: string) {
  const W = 360;
  const H = 180;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const read = (fromImage: boolean) => {
    const data = ctx.getImageData(0, 0, W, H).data;
    // Logos with transparency: use alpha. Opaque logos: pixels that differ from the corner color.
    let transparent = false;
    for (let i = 3; i < data.length; i += 4 * 17) if (data[i] < 250) transparent = true;
    const [cr, cg, cb] = [data[0], data[1], data[2]];
    const pts: number[] = [];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const on =
          !fromImage || transparent
            ? data[i + 3] > 128
            : Math.abs(data[i] - cr) + Math.abs(data[i + 1] - cg) + Math.abs(data[i + 2] - cb) > 90;
        if (on) pts.push(x, y);
      }
    }
    return pts;
  };

  if (form === 'logo' && logo) {
    try {
      const img = await loadImage(logo);
      const s = Math.min((W * 0.92) / img.width, (H * 0.92) / img.height);
      const w = img.width * s;
      const h = img.height * s;
      ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
      const pts = read(true); // throws if the image can't be read (no CORS)
      if (pts.length > 200) return { pts, W, H };
    } catch {
      /* fall back to the name */
    }
    ctx.clearRect(0, 0, W, H);
  }
  const text = (label || 'COdesign').trim();
  let size = 120;
  ctx.font = `700 ${size}px ${font}`;
  while (size > 18 && ctx.measureText(text).width > W * 0.94) {
    size -= 4;
    ctx.font = `700 ${size}px ${font}`;
  }
  ctx.fillStyle = '#000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, W / 2, H / 2);
  const pts = read(false);
  return pts.length > 200 ? { pts, W, H } : null;
}

async function createParticles(el: HTMLElement, initial: BackdropProps): Promise<Engine> {
  const THREE = await import('three');
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  el.appendChild(renderer.domElement);
  const rect = el.getBoundingClientRect();
  const aspect0 = Math.max(0.5, rect.width / Math.max(1, rect.height));
  const count = Math.round(Math.min(26000, Math.max(9000, (rect.width * rect.height) / 50)));

  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  const targets = new Float32Array(count * 2);
  const onTarget = new Float32Array(count);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geometry.setAttribute('aTarget', new THREE.BufferAttribute(targets, 2));
  geometry.setAttribute('aOnTarget', new THREE.BufferAttribute(onTarget, 1));

  const uniforms = {
    uTime: { value: 8 },
    uAspect: { value: aspect0 },
    uNoise: { value: 0.4 },
    uForm: { value: 0 },
    uPixel: { value: 1 },
    uMouse: { value: new THREE.Vector2(10, 10) },
    uMouseAmt: { value: 0.5 },
    uColA: { value: new THREE.Color() },
    uColB: { value: new THREE.Color() },
    uIntensity: { value: 0.8 },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: PARTICLE_VERTEX,
    fragmentShader: PARTICLE_FRAGMENT,
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(points);
  const camera = new THREE.Camera();

  const resize = () => {
    const { width, height } = el.getBoundingClientRect();
    renderer.setSize(width, height, false);
    uniforms.uAspect.value = Math.max(0.5, width / Math.max(1, height));
    // Point sizes follow the slide size, so a thumbnail and full screen look alike.
    uniforms.uPixel.value = renderer.getPixelRatio() * Math.max(0.6, height / 720) * 1.6;
  };
  const adapt = adaptiveRatio(renderer, Math.min(window.devicePixelRatio || 1, MAX_RATIO), resize);
  const ro = new ResizeObserver(resize);
  ro.observe(el);
  resize();

  let props = initial;
  const apply = (p: BackdropProps) => {
    props = p;
    const light = luma(p.background) > 0.55;
    // Glowing additive dots on dark pages; darker, normally blended dots on light pages.
    material.blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
    const a = new THREE.Color(p.colorA);
    const b = new THREE.Color(p.colorB);
    if (light) {
      a.lerp(new THREE.Color('#000000'), 0.35);
      b.lerp(new THREE.Color('#000000'), 0.55);
    }
    uniforms.uColA.value.copy(a);
    uniforms.uColB.value.copy(b);
    uniforms.uNoise.value = p.noise;
    uniforms.uIntensity.value = p.intensity;
    uniforms.uMouseAmt.value = p.mouse ?? 0.5;
    renderer.setClearColor(p.background, 1);
  };
  apply(initial);

  let forming = false;
  let disposed = false;
  const form = initial.form ?? 'flow';
  if (form !== 'flow') {
    const font = getComputedStyle(el).fontFamily || 'system-ui, sans-serif';
    formMask(form, initial.logo, initial.label, font).then((mask) => {
      if (!mask || disposed) return;
      // The logo sits right of center, about a third of the slide tall.
      const aspect = uniforms.uAspect.value;
      let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < mask.pts.length; i += 2) {
        minX = Math.min(minX, mask.pts[i]);
        maxX = Math.max(maxX, mask.pts[i]);
        minY = Math.min(minY, mask.pts[i + 1]);
        maxY = Math.max(maxY, mask.pts[i + 1]);
      }
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const s = Math.min((aspect * 0.85) / bw, 0.62 / bh);
      const cx = aspect * 0.4;
      const n = Math.round(count * 0.6);
      for (let i = 0; i < n; i++) {
        const j = Math.floor(Math.random() * (mask.pts.length / 2)) * 2;
        const x = mask.pts[j] - minX - bw / 2 + Math.random() - 0.5;
        const y = mask.pts[j + 1] - minY - bh / 2 + Math.random() - 0.5;
        targets[i * 2] = Math.min(aspect * 0.98, cx + x * s);
        targets[i * 2 + 1] = -y * s;
        onTarget[i] = 1;
      }
      geometry.attributes.aTarget.needsUpdate = true;
      geometry.attributes.aOnTarget.needsUpdate = true;
      forming = true;
      if (l.reduced) {
        uniforms.uForm.value = 1;
        render();
      }
    });
  }

  const ptr = pointer(el);
  const target = new THREE.Vector2();
  const render = () => renderer.render(scene, camera);
  let formDelay = 0.5;
  const l = loop((dt) => {
    uniforms.uTime.value += dt * props.speed;
    if (forming) {
      if (formDelay > 0) formDelay -= dt;
      else uniforms.uForm.value = Math.min(1, uniforms.uForm.value + dt / 2.6);
    }
    // Push particles only while the pointer is over the slide; otherwise park it far away.
    if (ptr.state.inside) {
      if (uniforms.uMouse.value.x > 5) uniforms.uMouse.value.set(ptr.state.x, ptr.state.y);
      target.set(ptr.state.x, ptr.state.y);
      uniforms.uMouse.value.lerp(target, 0.08);
    } else uniforms.uMouse.value.set(10, 10);
    render();
    adapt(dt);
  });

  return {
    update: (p) => {
      apply(p);
      if (l.reduced) render();
    },
    dispose: () => {
      disposed = true;
      l.stop();
      ro.disconnect();
      ptr.dispose();
      material.dispose();
      geometry.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

// ---------------------------------------------------------------------------
// Fluid ink: a small stable-fluids simulation (advect, vorticity, pressure solve)
// ---------------------------------------------------------------------------

const FLUID_VERTEX = /* glsl */ `
  uniform vec2 uTexel;
  varying vec2 vUv, vL, vR, vT, vB;
  void main() {
    vUv = uv;
    vL = uv - vec2(uTexel.x, 0.0);
    vR = uv + vec2(uTexel.x, 0.0);
    vT = uv + vec2(0.0, uTexel.y);
    vB = uv - vec2(0.0, uTexel.y);
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FLUID_HEAD = /* glsl */ `
  precision highp float;
  varying vec2 vUv, vL, vR, vT, vB;
`;

const FLUID_SHADERS = {
  advect: `${FLUID_HEAD}
    uniform sampler2D uVelocity, uSource;
    uniform vec2 uTexel;
    uniform float uDt, uDissipation;
    void main() {
      vec2 coord = vUv - uDt * texture2D(uVelocity, vUv).xy * uTexel;
      gl_FragColor = texture2D(uSource, coord) / (1.0 + uDissipation * uDt);
    }`,
  splat: `${FLUID_HEAD}
    uniform sampler2D uTarget;
    uniform float uAspect, uRadius;
    uniform vec2 uPoint;
    uniform vec3 uColor;
    void main() {
      vec2 p = vUv - uPoint;
      p.x *= uAspect;
      vec3 s = exp(-dot(p, p) / uRadius) * uColor;
      gl_FragColor = vec4(texture2D(uTarget, vUv).xyz + s, 1.0);
    }`,
  curl: `${FLUID_HEAD}
    uniform sampler2D uVelocity;
    void main() {
      float L = texture2D(uVelocity, vL).y, R = texture2D(uVelocity, vR).y;
      float T = texture2D(uVelocity, vT).x, B = texture2D(uVelocity, vB).x;
      gl_FragColor = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
    }`,
  vorticity: `${FLUID_HEAD}
    uniform sampler2D uVelocity, uCurl;
    uniform float uCurlStrength, uDt;
    void main() {
      float L = texture2D(uCurl, vL).x, R = texture2D(uCurl, vR).x;
      float T = texture2D(uCurl, vT).x, B = texture2D(uCurl, vB).x;
      float C = texture2D(uCurl, vUv).x;
      vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
      force /= length(force) + 1e-4;
      force *= uCurlStrength * C;
      force.y *= -1.0;
      vec2 v = texture2D(uVelocity, vUv).xy + force * uDt;
      gl_FragColor = vec4(clamp(v, -1000.0, 1000.0), 0.0, 1.0);
    }`,
  divergence: `${FLUID_HEAD}
    uniform sampler2D uVelocity;
    void main() {
      vec2 C = texture2D(uVelocity, vUv).xy;
      float L = texture2D(uVelocity, vL).x, R = texture2D(uVelocity, vR).x;
      float T = texture2D(uVelocity, vT).y, B = texture2D(uVelocity, vB).y;
      if (vL.x < 0.0) L = -C.x;
      if (vR.x > 1.0) R = -C.x;
      if (vT.y > 1.0) T = -C.y;
      if (vB.y < 0.0) B = -C.y;
      gl_FragColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
    }`,
  pressure: `${FLUID_HEAD}
    uniform sampler2D uPressure, uDivergence;
    void main() {
      float L = texture2D(uPressure, vL).x, R = texture2D(uPressure, vR).x;
      float T = texture2D(uPressure, vT).x, B = texture2D(uPressure, vB).x;
      float div = texture2D(uDivergence, vUv).x;
      gl_FragColor = vec4((L + R + B + T - div) * 0.25, 0.0, 0.0, 1.0);
    }`,
  gradient: `${FLUID_HEAD}
    uniform sampler2D uPressure, uVelocity;
    void main() {
      float L = texture2D(uPressure, vL).x, R = texture2D(uPressure, vR).x;
      float T = texture2D(uPressure, vT).x, B = texture2D(uPressure, vB).x;
      vec2 v = texture2D(uVelocity, vUv).xy - vec2(R - L, T - B);
      gl_FragColor = vec4(v, 0.0, 1.0);
    }`,
  display: `${FLUID_HEAD}
    uniform sampler2D uDye;
    uniform vec3 uBg;
    uniform float uIntensity, uGrain, uTime;
    uniform vec2 uRes;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main() {
      vec3 d = texture2D(uDye, vUv).rgb;
      float a = clamp(max(d.r, max(d.g, d.b)) * 1.6, 0.0, 1.0);
      vec3 ink = d / max(a, 1e-3);
      vec3 col = mix(uBg, ink, smoothstep(0.0, 1.0, a) * (0.35 + 0.65 * uIntensity));
      col = mix(uBg, col, smoothstep(1.3, 0.3, length(vUv - 0.5)));
      col += (hash(vUv * uRes + fract(uTime * 7.0)) - 0.5) * uGrain * 0.06;
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }`,
};

async function createFluid(el: HTMLElement, initial: BackdropProps): Promise<Engine> {
  const THREE = await import('three');
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) {
    renderer.dispose();
    throw new Error('No float render targets');
  }
  el.appendChild(renderer.domElement);
  renderer.autoClear = false;

  const rect = el.getBoundingClientRect();
  const aspect = Math.max(0.5, rect.width / Math.max(1, rect.height));
  const size = (short: number) =>
    aspect >= 1 ? [Math.round(short * aspect), short] : [short, Math.round(short / aspect)];
  const [simW, simH] = size(128);
  const [dyeW, dyeH] = size(512);

  const target = (w: number, h: number) =>
    new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
    });
  const pair = (w: number, h: number) => {
    let read = target(w, h);
    let write = target(w, h);
    return {
      get read() {
        return read;
      },
      get write() {
        return write;
      },
      swap() {
        [read, write] = [write, read];
      },
      dispose() {
        read.dispose();
        write.dispose();
      },
    };
  };
  const velocity = pair(simW, simH);
  const dye = pair(dyeW, dyeH);
  const pressure = pair(simW, simH);
  const divergence = target(simW, simH);
  const curl = target(simW, simH);

  const simTexel = new THREE.Vector2(1 / simW, 1 / simH);
  const mat = (fragment: string, uniforms: Record<string, { value: unknown }>) =>
    new THREE.ShaderMaterial({
      vertexShader: FLUID_VERTEX,
      fragmentShader: fragment,
      uniforms: { uTexel: { value: simTexel }, ...uniforms },
      depthTest: false,
      depthWrite: false,
    });
  const m = {
    advect: mat(FLUID_SHADERS.advect, {
      uVelocity: { value: null },
      uSource: { value: null },
      uDt: { value: 0 },
      uDissipation: { value: 0 },
    }),
    splat: mat(FLUID_SHADERS.splat, {
      uTarget: { value: null },
      uAspect: { value: aspect },
      uRadius: { value: 0.003 },
      uPoint: { value: new THREE.Vector2() },
      uColor: { value: new THREE.Vector3() },
    }),
    curl: mat(FLUID_SHADERS.curl, { uVelocity: { value: null } }),
    vorticity: mat(FLUID_SHADERS.vorticity, {
      uVelocity: { value: null },
      uCurl: { value: null },
      uCurlStrength: { value: 20 },
      uDt: { value: 0 },
    }),
    divergence: mat(FLUID_SHADERS.divergence, { uVelocity: { value: null } }),
    pressure: mat(FLUID_SHADERS.pressure, { uPressure: { value: null }, uDivergence: { value: null } }),
    gradient: mat(FLUID_SHADERS.gradient, { uPressure: { value: null }, uVelocity: { value: null } }),
    display: mat(FLUID_SHADERS.display, {
      uDye: { value: null },
      uBg: { value: new THREE.Color() },
      uIntensity: { value: 0.8 },
      uGrain: { value: 0.3 },
      uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
    }),
  };

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const camera = new THREE.Camera();
  const pass = (
    material: InstanceType<Three['ShaderMaterial']>,
    out: Parameters<InstanceType<Three['WebGLRenderer']>['setRenderTarget']>[0],
  ) => {
    quad.material = material;
    renderer.setRenderTarget(out);
    renderer.render(scene, camera);
  };

  const resize = () => {
    const { width, height } = el.getBoundingClientRect();
    renderer.setSize(width, height, false);
    (m.display.uniforms.uRes.value as InstanceType<Three['Vector2']>).set(width, height);
  };
  const adapt = adaptiveRatio(renderer, Math.min(window.devicePixelRatio || 1, MAX_RATIO), resize);
  const ro = new ResizeObserver(resize);
  ro.observe(el);
  resize();

  let props = initial;
  const colA = new THREE.Color();
  const colB = new THREE.Color();
  const apply = (p: BackdropProps) => {
    props = p;
    colA.set(p.colorA);
    colB.set(p.colorB);
    (m.display.uniforms.uBg.value as InstanceType<Three['Color']>).set(p.background);
    m.display.uniforms.uIntensity.value = p.intensity;
    m.display.uniforms.uGrain.value = p.grain;
    m.vorticity.uniforms.uCurlStrength.value = 6 + p.noise * 34;
  };
  apply(initial);

  const splat = (x: number, y: number, dx: number, dy: number, color: InstanceType<Three['Color']>, amount: number) => {
    const u = m.splat.uniforms;
    (u.uPoint.value as InstanceType<Three['Vector2']>).set(x, y);
    u.uRadius.value = 0.0028;
    u.uTarget.value = velocity.read.texture;
    (u.uColor.value as InstanceType<Three['Vector3']>).set(dx, dy, 0);
    pass(m.splat, velocity.write);
    velocity.swap();
    u.uRadius.value = 0.0045;
    u.uTarget.value = dye.read.texture;
    (u.uColor.value as InstanceType<Three['Vector3']>).set(color.r * amount, color.g * amount, color.b * amount);
    pass(m.splat, dye.write);
    dye.swap();
  };

  const step = (dt: number) => {
    m.curl.uniforms.uVelocity.value = velocity.read.texture;
    pass(m.curl, curl);
    m.vorticity.uniforms.uVelocity.value = velocity.read.texture;
    m.vorticity.uniforms.uCurl.value = curl.texture;
    m.vorticity.uniforms.uDt.value = dt;
    pass(m.vorticity, velocity.write);
    velocity.swap();
    m.divergence.uniforms.uVelocity.value = velocity.read.texture;
    pass(m.divergence, divergence);
    m.pressure.uniforms.uDivergence.value = divergence.texture;
    for (let i = 0; i < 16; i++) {
      m.pressure.uniforms.uPressure.value = pressure.read.texture;
      pass(m.pressure, pressure.write);
      pressure.swap();
    }
    m.gradient.uniforms.uPressure.value = pressure.read.texture;
    m.gradient.uniforms.uVelocity.value = velocity.read.texture;
    pass(m.gradient, velocity.write);
    velocity.swap();
    const a = m.advect.uniforms;
    a.uDt.value = dt;
    a.uVelocity.value = velocity.read.texture;
    a.uSource.value = velocity.read.texture;
    a.uDissipation.value = 0.25;
    pass(m.advect, velocity.write);
    velocity.swap();
    a.uVelocity.value = velocity.read.texture;
    a.uSource.value = dye.read.texture;
    a.uDissipation.value = 0.55;
    pass(m.advect, dye.write);
    dye.swap();
  };

  // Two slow emitters keep the ink moving when nobody touches the mouse.
  let clock = 0;
  const emit = (dt: number) => {
    for (let e = 0; e < 2; e++) {
      const ph = clock * (0.18 + e * 0.07) + e * 2.4;
      const x = 0.5 + 0.34 * Math.sin(ph * 1.3) + (e ? 0.12 : -0.08);
      const y = 0.5 + 0.3 * Math.sin(ph * 0.9 + 1.1);
      const vx = 0.34 * 1.3 * Math.cos(ph * 1.3) * (0.18 + e * 0.07);
      const vy = 0.3 * 0.9 * Math.cos(ph * 0.9 + 1.1) * (0.18 + e * 0.07);
      splat(x, y, vx * 900, vy * 900, e ? colB : colA, dt * 4.5);
    }
  };

  const ptr = pointer(el);
  const last = { x: 0, y: 0, ok: false };
  const render = () => {
    m.display.uniforms.uDye.value = dye.read.texture;
    m.display.uniforms.uTime.value = clock;
    pass(m.display, null);
  };

  // Prewarm, so the first (or reduced-motion) frame already shows ink.
  for (let i = 0; i < 140; i++) {
    clock += 1 / 60;
    emit(1 / 60);
    step(1 / 60);
  }

  const l = loop((dt) => {
    const sdt = Math.min(dt * props.speed, 1 / 30);
    if (sdt > 0) {
      clock += sdt;
      emit(sdt);
      const px = ptr.state.x + 0.5;
      const py = ptr.state.y + 0.5;
      const force = (props.mouse ?? 0.5) * 2;
      if (force > 0 && ptr.state.inside && last.ok) {
        const dx = px - last.x;
        const dy = py - last.y;
        if (Math.abs(dx) + Math.abs(dy) > 0.0005)
          splat(
            px,
            py,
            dx * 5000 * force,
            dy * 5000 * force,
            Math.random() < 0.5 ? colA : colB,
            0.35 * Math.min(1, force),
          );
      }
      Object.assign(last, { x: px, y: py, ok: ptr.state.inside });
      step(sdt);
    }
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
      Object.values(m).forEach((x) => x.dispose());
      quad.geometry.dispose();
      [velocity, dye, pressure].forEach((x) => x.dispose());
      divergence.dispose();
      curl.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
