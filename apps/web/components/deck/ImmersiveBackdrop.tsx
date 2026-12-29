'use client';

import { useEffect, useRef, useState } from 'react';
import type { ScenePreset } from '@pm-deck/shared';
import { buildScene, type Three } from './sceneProgram';
import { useSceneStill } from './sceneStill';
import { placed, stillBackground } from './scenes';
import { CustomBackdrop } from './CustomBackdrop';

/**
 * Immersive backgrounds, drawn behind the active slide.
 *
 * Every preset is one full-screen shader (one draw call); only the chosen preset's code is
 * compiled. aurora / silk / mesh are soft color fields; drift (motion-blurred hills) and halo (a
 * glowing tilted ring) are cinematic; horizon, reeded, threads, tide, blocks and pulse are in sceneShaders.ts
 * (the program around them: sceneProgram.ts; thumbnails: one real frame of it, sceneStill.ts).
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

/** The CSS stand-in where WebGL isn't there: roughly the scene's strength, and no hard edges when it is made small. */
function CssStill(props: BackdropProps) {
  const small = (props.zoom ?? 1) < 1;
  const fade = small ? 'radial-gradient(closest-side, #000 35%, transparent)' : undefined;
  return (
    <div
      className="backdrop-still"
      style={{
        background: stillBackground(props.preset, props),
        transform: placed(props),
        opacity: Math.min(1, Math.max(0.15, props.intensity * 1.4)),
        maskImage: fade,
        WebkitMaskImage: fade,
      }}
    />
  );
}

/** Thumbnails: the live scene's own first frame as a picture, so a thumbnail always looks like its slide. */
function StillBackdrop(props: BackdropProps) {
  const still = useSceneStill(props);
  return (
    <div className="backdrop" aria-hidden style={{ background: props.background }} data-still={still ? 'ready' : 'drawing'}>
      {still === 'none' ? (
        <CssStill {...props} />
      ) : (
        still && <div className="backdrop-still" style={{ background: `url("${still}") center / 100% 100%` }} />
      )}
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
      {fallback && <CssStill {...props} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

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

async function createShader(el: HTMLElement, initial: BackdropProps): Promise<Engine> {
  const THREE = await import('three');
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });

  const { scene, camera, material, mesh, uniforms, set } = buildScene(THREE, initial);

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
    set(p);
  };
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
