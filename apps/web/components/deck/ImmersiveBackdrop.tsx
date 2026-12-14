'use client';

import { useEffect, useRef, useState } from 'react';
import type { ScenePreset } from '@pm-deck/shared';

/**
 * Immersive backgrounds, drawn behind the active slide.
 *
 *  - aurora / silk / mesh: full-screen shaders (cheap, one draw call)
 *  - orbs: a real Three.js scene with glossy, slowly deforming spheres that react
 *    to the pointer, in the spirit of the co.design website hero
 *
 * The AI and the editor only pick a preset and its settings (grain, noise, speed,
 * intensity); nobody writes shader code per deck.
 *
 * Safety for live pitches: capped pixel ratio, paused when the tab is hidden, a
 * still frame for reduced motion, CSS fallback without WebGL.
 */

export interface BackdropProps {
  preset: ScenePreset;
  noise: number;
  speed: number;
  intensity: number;
  grain: number;
  colorA: string;
  colorB: string;
  background: string;
  orb: string;
}

type Engine = { update: (p: BackdropProps) => void; dispose: () => void };

export function ImmersiveBackdrop(props: BackdropProps) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [fallback, setFallback] = useState(false);
  const kind = props.preset === 'orbs' ? 'orbs' : 'shader';

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const el = host.current;
      if (!el) return;
      try {
        const e = kind === 'orbs' ? await createOrbs(el, latest.current) : await createShader(el, latest.current);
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
      style={
        fallback
          ? {
              background: `radial-gradient(120% 80% at 20% 10%, ${props.colorA}66, transparent 60%), radial-gradient(90% 70% at 90% 90%, ${props.colorB}55, transparent 60%), ${props.background}`,
            }
          : undefined
      }
    />
  );
}

// ---------------------------------------------------------------------------
// Shared render loop helpers
// ---------------------------------------------------------------------------

function loop(el: HTMLElement, frame: (dt: number) => void) {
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

function pointer(el: HTMLElement) {
  const state = { x: 0, y: 0, vx: 0, vy: 0, energy: 0 };
  const onMove = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = 0.5 - (e.clientY - r.top) / r.height;
    state.energy = Math.min(1, state.energy + Math.hypot(x - state.x, y - state.y) * 3);
    state.x = x;
    state.y = y;
  };
  window.addEventListener('pointermove', onMove);
  return { state, dispose: () => window.removeEventListener('pointermove', onMove) };
}

// ---------------------------------------------------------------------------
// Shader presets: aurora, silk, mesh
// ---------------------------------------------------------------------------

const MODES: Record<Exclude<ScenePreset, 'orbs'>, number> = { aurora: 0, silk: 1, mesh: 2 };

const vertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const fragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform vec2 uRes;
  uniform vec2 uMouse;
  uniform vec3 uColA;
  uniform vec3 uColB;
  uniform vec3 uBg;
  uniform int uMode;
  uniform float uNoise;
  uniform float uIntensity;
  uniform float uGrain;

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

  // Domain-warped smoke: soft ribbons of light (the "aura" look).
  vec3 aurora(vec2 uv, float t) {
    vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0) * 1.5 + uMouse * 0.15;
    float warp = 1.2 + uNoise * 3.0;
    vec2 q = vec2(fbm(p + t * 0.05), fbm(p + vec2(5.2, 1.3) - t * 0.04));
    vec2 r = vec2(fbm(p + q * warp + vec2(1.7, 9.2) + t * 0.07), fbm(p + q * warp + vec2(8.3, 2.8) - t * 0.06));
    float f = fbm(p + r * warp);
    float band = smoothstep(0.3, 0.9, f);
    vec3 col = mix(uBg, uColA, band * uIntensity);
    col = mix(col, uColB, smoothstep(0.6, 1.15, length(r) + f * 0.3) * 0.7 * uIntensity);
    return col;
  }

  // Folded silk: a lit height field with deep soft folds and satin highlights.
  float smoothN(vec2 p) { return noise(p) * 0.65 + noise(p * 2.1 + 3.7) * 0.35; }
  float silkH(vec2 p, float t) {
    float w = smoothN(p * 0.28 + vec2(t * 0.03, -t * 0.02)) * (1.2 + uNoise * 2.6);
    float a = sin(p.x * 1.1 + p.y * 0.55 + w * 2.2 + t * 0.16);
    float b = sin(p.x * 0.45 - p.y * 0.3 + w * 1.4 - t * 0.1);
    return (a * 0.75 + b * 0.25) * 0.5 + 0.5;
  }
  vec3 silk(vec2 uv, float t) {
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
  }

  // Mesh gradient: large soft color fields drifting slowly, one follows the pointer.
  vec3 mesh(vec2 uv, float t) {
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
  }

  void main() {
    float t = uTime;
    vec3 col = uMode == 0 ? aurora(vUv, t) : uMode == 1 ? silk(vUv, t) : mesh(vUv, t);
    col = mix(uBg, col, smoothstep(1.3, 0.3, length(vUv - 0.5)));
    col += (hash(vUv * uRes + fract(t * 7.0)) - 0.5) * uGrain * 0.06;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

async function createShader(el: HTMLElement, initial: BackdropProps): Promise<Engine> {
  const THREE = await import('three');
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  el.appendChild(renderer.domElement);

  const uniforms = {
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uMouse: { value: new THREE.Vector2() },
    uColA: { value: new THREE.Color() },
    uColB: { value: new THREE.Color() },
    uBg: { value: new THREE.Color() },
    uMode: { value: 0 },
    uNoise: { value: 0.4 },
    uIntensity: { value: 0.8 },
    uGrain: { value: 0.3 },
  };
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();
  const material = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  scene.add(mesh);

  const resize = () => {
    const { width, height } = el.getBoundingClientRect();
    renderer.setSize(width, height, false);
    uniforms.uRes.value.set(width, height);
  };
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
    uniforms.uMode.value = MODES[p.preset as keyof typeof MODES] ?? 0;
    uniforms.uNoise.value = p.noise;
    uniforms.uIntensity.value = p.intensity;
    uniforms.uGrain.value = p.grain;
  };
  apply(initial);
  // Start a little way into the animation so a still frame already looks composed.
  uniforms.uTime.value = 6;

  const l = loop(el, (dt) => {
    uniforms.uTime.value += dt * props.speed;
    target.set(ptr.state.x, ptr.state.y);
    uniforms.uMouse.value.lerp(target, 0.04);
    render();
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
// Orbs: glossy deforming spheres (co.design hero style)
// ---------------------------------------------------------------------------

const NOISE3 = /* glsl */ `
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

async function createOrbs(el: HTMLElement, initial: BackdropProps): Promise<Engine> {
  const THREE = await import('three');
  const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js');

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  el.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 0, 12);

  // Background: page color with soft lifted edges, like the co.design hero.
  const bgUniforms = {
    uBg: { value: new THREE.Color() },
    uLift: { value: new THREE.Color() },
    uGrain: { value: 0.3 },
    uTime: { value: 0 },
  };
  const bgMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: bgUniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }`,
      fragmentShader: `
        precision highp float; varying vec2 vUv;
        uniform vec3 uBg; uniform vec3 uLift; uniform float uGrain; uniform float uTime;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        void main(){
          float edge = smoothstep(0.15, 0.75, abs(vUv.x - 0.42)) * 0.8 + smoothstep(0.4, 1.0, vUv.y) * 0.25;
          vec3 col = mix(uBg, uLift, edge);
          col += (hash(vUv * 900.0 + fract(uTime)) - 0.5) * uGrain * 0.05;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  bgMesh.renderOrder = -1;
  bgMesh.frustumCulled = false;
  scene.add(bgMesh);

  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(-4, 6, 6);
  const rim = new THREE.DirectionalLight(0xffffff, 2.2);
  rim.position.set(5, -2, -4);
  scene.add(key, rim);

  const blobUniforms = { uTime: { value: 0 }, uAmp: { value: 0.08 }, uFreq: { value: 0.75 } };
  const material = new THREE.MeshPhysicalMaterial({
    metalness: 0.1,
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.24,
    sheen: 0.55,
    sheenRoughness: 0.5,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, blobUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime; uniform float uAmp; uniform float uFreq;
        ${NOISE3}
        vec3 displace(vec3 p) {
          float n = snoise(p * uFreq + vec3(uTime * 0.16, uTime * 0.11, 0.0));
          return p + normalize(p) * n * uAmp;
        }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `vec3 nrm0 = normalize(normal);
        vec3 tng = normalize(cross(nrm0, abs(nrm0.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
        vec3 btg = normalize(cross(nrm0, tng));
        float eps = 0.01;
        vec3 d0 = displace(position);
        vec3 d1 = displace(position + tng * eps);
        vec3 d2 = displace(position + btg * eps);
        vec3 objectNormal = normalize(cross(d1 - d0, d2 - d0));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = d0;');
  };

  const geo = new THREE.SphereGeometry(1, 160, 160);
  const orbs = [
    { mesh: new THREE.Mesh(geo, material), at: [0.06, -0.12, 0], size: 0.4, depth: 1.0, phase: 0 },
    { mesh: new THREE.Mesh(geo, material), at: [0.34, 0.26, -2], size: 0.2, depth: 0.6, phase: 1.7 },
    { mesh: new THREE.Mesh(geo, material), at: [-0.56, 0.04, -1], size: 0.3, depth: 0.8, phase: 3.1 },
  ];
  orbs.forEach((o) => scene.add(o.mesh));

  let viewW = 1;
  let viewH = 1;
  const layout = () => {
    orbs.forEach((o) => {
      const z = o.at[2];
      const h = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (camera.position.z - z);
      viewH = h;
      viewW = h * camera.aspect;
      o.mesh.scale.setScalar(o.size * Math.min(viewH, viewW * 0.75));
      o.mesh.userData.base = new THREE.Vector3(o.at[0] * viewW, o.at[1] * viewH, z);
    });
  };
  const resize = () => {
    const { width, height } = el.getBoundingClientRect();
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    layout();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(el);
  resize();

  let props = initial;
  const ptr = pointer(el);
  const smooth = new THREE.Vector2();
  const apply = (p: BackdropProps) => {
    props = p;
    material.color.set(p.orb);
    bgUniforms.uBg.value.set(p.background);
    bgUniforms.uLift.value.set(p.background).lerp(new THREE.Color(p.colorB), 0.28 * p.intensity);
    bgUniforms.uGrain.value = p.grain;
    rim.color.set(p.colorB);
    material.sheenColor.set(p.colorB);
    rim.intensity = 0.8 + 1.6 * p.intensity;
    key.intensity = 0.15 + 0.35 * p.intensity;
  };
  apply(initial);

  let t = 4;
  const render = () => renderer.render(scene, camera);
  const l = loop(el, (dt) => {
    t += dt * props.speed;
    smooth.lerp(new THREE.Vector2(ptr.state.x, ptr.state.y), 0.05);
    ptr.state.energy *= 0.96;
    blobUniforms.uTime.value = t;
    blobUniforms.uAmp.value = 0.02 + props.noise * 0.12 + ptr.state.energy * 0.08;
    bgUniforms.uTime.value = t;
    orbs.forEach((o) => {
      const base = o.mesh.userData.base as InstanceType<typeof THREE.Vector3>;
      o.mesh.position.set(
        base.x + smooth.x * o.depth * 0.6 + Math.sin(t * 0.3 + o.phase) * 0.08 * viewH,
        base.y + smooth.y * o.depth * 0.4 + Math.cos(t * 0.25 + o.phase) * 0.06 * viewH,
        base.z,
      );
      o.mesh.rotation.set(smooth.y * 0.6 + t * 0.05, smooth.x * 0.8 + t * 0.07, 0);
    });
    render();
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
      geo.dispose();
      material.dispose();
      (bgMesh.material as InstanceType<typeof THREE.ShaderMaterial>).dispose();
      bgMesh.geometry.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
