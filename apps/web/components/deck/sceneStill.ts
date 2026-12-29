import { useEffect, useState } from 'react';
import { buildScene, type SceneLook, type Three } from './sceneProgram';

/**
 * Still pictures of the live scenes, for thumbnails: one frame of the same shader, at the size slides are laid out in.
 * One hidden WebGL canvas draws them all, one after the other (browsers allow only a few canvases), and is let go when
 * there is nothing left to draw. Pictures are kept by what they show, so equal backgrounds are drawn once.
 */
const W = 1280;
const H = 720;
const KEEP = 80;
const IDLE_MS = 8000;

/** An address of the picture, or 'none' where it can't be drawn (no WebGL, a PM's own HTML scene). */
type Still = string;
interface Entry {
  still?: Still;
  wait: Promise<Still>;
  users: number;
}
const kept = new Map<string, Entry>();

const keyOf = (p: SceneLook) =>
  [p.preset, p.noise, p.intensity, p.grain, p.colorA, p.colorB, p.background, p.x ?? 0, p.y ?? 0, p.zoom ?? 1].join('|');

interface Studio {
  THREE: Three;
  renderer: InstanceType<Three['WebGLRenderer']>;
  scenes: Map<string, ReturnType<typeof buildScene>>;
}
let studio: Studio | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
let queue: Promise<unknown> = Promise.resolve();

function close() {
  if (!studio) return;
  for (const s of studio.scenes.values()) {
    s.material.dispose();
    s.mesh.geometry.dispose();
  }
  studio.renderer.dispose();
  studio.renderer.forceContextLoss();
  studio = null;
}

async function draw(look: SceneLook): Promise<Still> {
  if (look.preset === 'custom') return 'none';
  clearTimeout(idle);
  try {
    if (!studio) {
      const THREE = await import('three');
      const renderer = new THREE.WebGLRenderer({ antialias: false });
      renderer.setPixelRatio(1);
      renderer.setSize(W, H, false);
      studio = { THREE, renderer, scenes: new Map() };
    }
    const { THREE, renderer, scenes } = studio;
    let s = scenes.get(look.preset);
    if (!s) {
      s = buildScene(THREE, look);
      s.uniforms.uRes.value.set(W, H);
      scenes.set(look.preset, s);
      await renderer.compileAsync(s.scene, s.camera).catch(() => undefined);
    }
    s.set(look);
    renderer.render(s.scene, s.camera);
    if (renderer.getContext().isContextLost()) throw new Error('context lost');
    const blob = await new Promise<Blob | null>((done) => renderer.domElement.toBlob(done, 'image/webp', 0.9));
    return blob ? URL.createObjectURL(blob) : 'none';
  } catch {
    close();
    return 'none';
  } finally {
    idle = setTimeout(close, IDLE_MS);
  }
}

function take(key: string, look: SceneLook): Entry {
  const had = kept.get(key);
  if (had) return had;
  const wait = queue.then(() => draw(look));
  queue = wait;
  const entry: Entry = { wait, users: 0 };
  void wait.then((still) => (entry.still = still));
  kept.set(key, entry);
  // Forget the oldest pictures nobody shows any more.
  for (const [k, e] of kept) {
    if (kept.size <= KEEP) break;
    if (e.users || !e.still || k === key) continue;
    if (e.still !== 'none') URL.revokeObjectURL(e.still);
    kept.delete(k);
  }
  return entry;
}

/** The scene's still picture; null while it is drawn the first time, the picture before while a change is drawn. */
export function useSceneStill(look: SceneLook): Still | null {
  const key = keyOf(look);
  const [still, setStill] = useState<Still | null>(() => kept.get(key)?.still ?? null);
  useEffect(() => {
    let on = true;
    let entry: Entry | undefined;
    const start = () => {
      entry = take(key, look);
      entry.users++;
      if (entry.still) setStill(entry.still);
      else void entry.wait.then((s) => on && setStill(s));
    };
    // While a slider is dragged only the value it stops at is drawn.
    const timer = still && !kept.has(key) ? setTimeout(start, 200) : undefined;
    if (!timer) start();
    return () => {
      on = false;
      clearTimeout(timer);
      if (entry) entry.users--;
    };
    // The key holds everything the picture depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return still;
}

/** Every still asked for so far is drawn (the PDF waits for this before it prints). */
export const stillsReady = () => queue;
