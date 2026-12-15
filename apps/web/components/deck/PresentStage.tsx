'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_TRANSITION, type Deck, type Slide, type TransitionKind } from '@pm-deck/shared';
import { ImmersiveBackdrop, type BackdropProps } from './ImmersiveBackdrop';
import { SlideView } from './SlideView';
import { backdropProps } from './theme';
import { MASK_TRANSITIONS, ease, maskFrame, prepareMasks, readyMasks } from './transitions';

/**
 * Presenting: the current slide, with a transition from the previous one.
 *
 * With a continuous background (the default), live scenes are drawn here, behind the
 * slides, instead of inside each slide: when two slides in a row use the same scene it
 * keeps running and its colors blend across; a different scene comes in with the same
 * transition as the slide. Used by present mode, the transition preview and the client player.
 */
export function PresentStage({
  deck,
  slides,
  index,
  goTo,
  numberOf = (i) => i + 1,
  step,
}: {
  deck: Deck;
  slides: Slide[];
  index: number;
  /** Click steps revealed on the current slide (elements animated "on click"); unset = no animations. */
  step?: number;
  goTo: (slideId: string) => void;
  /** Slide number to show in the footer. */
  numberOf?: (index: number) => number;
}) {
  const tr = deck.theme.transition ?? DEFAULT_TRANSITION;
  const [shown, setShown] = useState(index);
  const [run, setRun] = useState<{ from: number; kind: TransitionKind; dir: 1 | -1; id: number } | null>(null);
  const outRef = useRef<HTMLDivElement>(null);
  const inRef = useRef<HTMLDivElement>(null);
  const outSceneRef = useRef<HTMLDivElement>(null);
  const inSceneRef = useRef<HTMLDivElement>(null);

  const continuous = tr.continuous;
  const scenes = useMemo(
    () => slides.map((s) => (continuous ? backdropProps(deck, s) : null)),
    [deck, slides, continuous],
  );
  const inScene = scenes[shown] ?? null;
  const outScene = run ? (scenes[run.from] ?? null) : null;
  const shared = !!inScene && !!outScene && sceneKey(inScene) === sceneKey(outScene);

  // Live scenes that have drawn their first frame, by key.
  const readyScenes = useRef(new Set<string>());
  const waitFor = run && inScene && !shared ? sceneKey(inScene) : null;

  // Draw the mask transitions this deck uses ahead of time, both directions.
  const maskKinds = [...new Set([tr.kind, ...slides.map((s) => s.transition)])]
    .filter((k): k is TransitionKind => !!k && MASK_TRANSITIONS.has(k))
    .join(',');
  useEffect(() => {
    if (!maskKinds) return;
    let stop = false;
    (async () => {
      for (const k of maskKinds.split(',') as TransitionKind[])
        for (const dir of [1, -1] as const) {
          if (stop) return;
          await prepareMasks(k, dir);
        }
    })();
    return () => {
      stop = true;
    };
  }, [maskKinds]);

  // A new index starts a transition from the slide on screen.
  useEffect(() => {
    if (index === shown) return;
    const to = slides[index];
    const kind = to?.transition ?? tr.kind;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setShown(index);
    if (!to || !slides[shown] || kind === 'cut' || reduced || tr.duration <= 0) setRun(null);
    else setRun({ from: shown, kind, dir: index > shown ? 1 : -1, id: performance.now() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // Animate the running transition by writing styles straight to the layers.
  useLayoutEffect(() => {
    if (!run) return;
    const layers = { in: [inRef.current, inSceneRef.current], out: [outRef.current, outSceneRef.current] };
    const masks = MASK_TRANSITIONS.has(run.kind) ? readyMasks(run.kind, run.dir) : null;
    // Masks still being drawn (first change right after opening): fade this once.
    const kind = MASK_TRANSITIONS.has(run.kind) && !masks ? 'fade' : run.kind;
    if (MASK_TRANSITIONS.has(run.kind)) prepareMasks(run.kind, run.dir);
    const set = (els: (HTMLDivElement | null)[], style: Partial<CSSStyleDeclaration>) =>
      els.forEach((el) => el && Object.assign(el.style, style));
    const clear = () =>
      [...layers.in, ...layers.out].forEach(
        (el) =>
          el && Object.assign(el.style, { opacity: '', transform: '', filter: '', maskImage: '', webkitMaskImage: '' }),
      );

    const frame = (p: number) => {
      const e = ease(p);
      if (masks) {
        const { inUrl, outUrl } = maskFrame(masks, e);
        set(layers.in, { maskImage: inUrl, webkitMaskImage: inUrl });
        set(layers.out, { maskImage: outUrl, webkitMaskImage: outUrl });
        return;
      }
      // Backgrounds cross-fade under push and zoom, so only the content moves.
      set([layers.in[1]], { opacity: String(e) });
      set([layers.out[1]], { opacity: String(1 - e) });
      if (kind === 'fade') {
        set([layers.in[0]], { opacity: String(e) });
        set([layers.out[0]], { opacity: String(1 - e) });
      } else if (kind === 'push') {
        set([layers.in[0]], { transform: `translateX(${(1 - e) * 100 * run.dir}%)` });
        set([layers.out[0]], { transform: `translateX(${-e * 100 * run.dir}%)` });
      } else if (kind === 'zoom') {
        set([layers.in[0]], {
          opacity: String(e),
          transform: `scale(${0.94 + 0.06 * e})`,
          filter: `blur(${(1 - e) * 8}px)`,
        });
        set([layers.out[0]], {
          opacity: String(1 - e),
          transform: `scale(${1 + 0.08 * e})`,
          filter: `blur(${e * 10}px)`,
        });
      }
    };

    frame(0);
    // A new scene compiles its shader first, which can stall the page for a moment: hold the
    // first frame until it has drawn (at most 1.5s), so the transition doesn't freeze and jump.
    const asked = performance.now();
    let start = -1;
    const ms = tr.duration * 1000;
    let raf = 0;
    const tick = () => {
      const now = performance.now();
      if (start < 0) {
        if (waitFor && !readyScenes.current.has(waitFor) && now - asked < 1500) {
          raf = requestAnimationFrame(tick);
          return;
        }
        start = now;
      }
      const p = Math.min(1, (now - start) / ms);
      frame(p);
      if (p < 1) raf = requestAnimationFrame(tick);
      else {
        // Hide the outgoing layers before showing the incoming ones in full: slides over a running
        // scene are transparent, so a cleared-but-not-yet-removed old slide would flash through.
        set(layers.out, { opacity: '0', maskImage: 'none', webkitMaskImage: 'none' });
        set(layers.in, { opacity: '', transform: '', filter: '', maskImage: '', webkitMaskImage: '' });
        setRun(null);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      clear();
    };
  }, [run, tr.duration]); // waitFor follows run

  const slideLayer = (i: number, role: 'in' | 'out') => {
    const s = slides[i];
    if (!s) return null;
    return (
      <div key={`slide:${s.id}`} className="pstage-layer" ref={role === 'in' ? inRef : outRef}>
        <SlideView
          deck={deck}
          slide={s}
          visible={slides}
          editable={false}
          number={numberOf(i)}
          onCommit={() => {}}
          goTo={goTo}
          sceneOutside={continuous}
          step={role === 'in' ? step : undefined}
        />
      </div>
    );
  };

  return (
    <div className="pstage">
      {outScene && !shared && (
        <div key={`scene:${sceneKey(outScene)}`} className="pstage-layer" ref={outSceneRef}>
          <SceneLayer target={outScene} duration={tr.duration} ready={readyScenes} />
        </div>
      )}
      {inScene && (
        <div key={`scene:${sceneKey(inScene)}`} className="pstage-layer" ref={shared ? undefined : inSceneRef}>
          <SceneLayer target={inScene} duration={tr.duration} ready={readyScenes} />
        </div>
      )}
      {run && slideLayer(run.from, 'out')}
      {slideLayer(shown, 'in')}
    </div>
  );
}

/** Scenes with the same key can keep running and just blend their settings. */
function sceneKey(p: BackdropProps) {
  return p.preset;
}

function mixHex(a: string, b: string, t: number) {
  const p = (h: string) => {
    const s = h.replace('#', '');
    const full = s.length === 3 ? s.replace(/./g, (c) => c + c) : s.slice(0, 6);
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const [x, y] = [p(a), p(b)];
  return (
    '#' +
    x
      .map((v, i) =>
        Math.round(v + (y[i] - v) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

function mixProps(a: BackdropProps, b: BackdropProps, t: number): BackdropProps {
  const n = (x: number | undefined, y: number | undefined) => (x ?? 0) + ((y ?? 0) - (x ?? 0)) * t;
  return {
    ...b,
    noise: n(a.noise, b.noise),
    speed: n(a.speed, b.speed),
    intensity: n(a.intensity, b.intensity),
    grain: n(a.grain, b.grain),
    mouse: n(a.mouse ?? 0.5, b.mouse ?? 0.5),
    x: n(a.x, b.x),
    y: n(a.y, b.y),
    zoom: n(a.zoom ?? 1, b.zoom ?? 1),
    colorA: mixHex(a.colorA, b.colorA, t),
    colorB: mixHex(a.colorB, b.colorB, t),
    background: mixHex(a.background, b.background, t),
  };
}

/** A live scene whose settings and colors glide to new values instead of jumping. */
function SceneLayer({
  target,
  duration,
  ready,
}: {
  target: BackdropProps;
  duration: number;
  ready: { current: Set<string> };
}) {
  const key = sceneKey(target);
  useEffect(() => () => void ready.current.delete(key), [key, ready]);
  const [props, setProps] = useState(target);
  const current = useRef(target);
  const sig = JSON.stringify(target);
  useEffect(() => {
    const from = current.current;
    const to = target;
    if (JSON.stringify(from) === sig) return;
    const start = performance.now();
    const ms = Math.max(1, duration * 1000 * 1.4);
    let raf = 0;
    const tick = () => {
      const k = Math.min(1, (performance.now() - start) / ms);
      const next = k >= 1 ? to : mixProps(from, to, ease(k));
      current.current = next;
      setProps(next);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, duration]);
  return <ImmersiveBackdrop {...props} onReady={() => ready.current.add(key)} />;
}
