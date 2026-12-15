'use client';

import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { sceneOf, type DeviceScene, type ImageCrop, type ImageFx, type MockupFrame } from '@pm-deck/shared';

/** CSS for a cropped picture: fill the frame, then zoom around the focus point. */
export function cropStyle(crop: ImageCrop | undefined): CSSProperties | undefined {
  if (!crop) return undefined;
  const at = `${(crop.x * 100).toFixed(2)}% ${(crop.y * 100).toFixed(2)}%`;
  return {
    objectFit: 'cover',
    objectPosition: at,
    transformOrigin: at,
    transform: crop.zoom > 1.001 ? `scale(${crop.zoom.toFixed(3)})` : undefined,
  };
}

/** CSS for image adjustments: filters on the picture, a tint over it, corners and shadow on the frame. */
export function fxProps(fx: ImageFx | undefined): { style: CSSProperties; className: string } {
  if (!fx) return { style: {}, className: '' };
  const f: string[] = [];
  if (fx.gray) f.push(`grayscale(${fx.gray})`);
  if (fx.bright !== undefined && fx.bright !== 1) f.push(`brightness(${fx.bright})`);
  if (fx.contrast !== undefined && fx.contrast !== 1) f.push(`contrast(${fx.contrast})`);
  if (fx.blur) f.push(`blur(${fx.blur}cqw)`);
  const v: Record<string, string> = {};
  if (f.length) v['--fxf'] = f.join(' ');
  if (fx.tint && fx.tintAlpha) {
    v['--fxt'] = fx.tint;
    v['--fxta'] = String(fx.tintAlpha);
  }
  if (fx.radius) v['--fxr'] = `${fx.radius}cqw`;
  return {
    style: v as CSSProperties,
    className: [
      'has-fx',
      f.length && 'fx-filter',
      fx.tint && fx.tintAlpha && 'fx-tint',
      fx.radius && 'fx-round',
      fx.shadow && 'fx-shadow',
    ]
      .filter(Boolean)
      .join(' '),
  };
}

/**
 * Device frames for references and case studies. When there is no screenshot yet
 * (src === '') we draw a skeleton preview so the slide still reads well. In
 * milestone 2 the reference repo fills `src` with an auto-captured section shot.
 */
export function Mockup({
  frame,
  src,
  alt,
  label,
  crop,
  fx,
}: {
  frame: MockupFrame;
  src: string;
  alt: string;
  label?: string;
  crop?: ImageCrop;
  fx?: ImageFx;
}) {
  const look = fxProps(fx);
  const screen = src ? (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="mock-img" loading="lazy" style={cropStyle(crop)} />
      {look.className.includes('fx-tint') && <span className="mock-tint" aria-hidden />}
    </>
  ) : (
    <Skeleton label={label ?? alt} compact={frame === 'phone'} />
  );
  const k = (base: string) => [base, look.className].filter(Boolean).join(' ');

  const scene = sceneOf(frame);
  if (scene)
    return (
      <SceneMockup scene={scene} className={k('mock mock-scene')} style={look.style}>
        {src ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={alt} className="mock-img" loading="lazy" style={cropStyle(crop)} />
            {look.className.includes('fx-tint') && <span className="mock-tint" aria-hidden />}
          </>
        ) : (
          <Skeleton label={label ?? alt} compact={scene.device === 'phone'} />
        )}
      </SceneMockup>
    );

  // No picture yet, no device frame: a plain empty box, like an input waiting for a picture.
  if (frame === 'none' && !src)
    return (
      <div className="mock mock-none mock-empty">
        <span className="img-empty">
          <svg viewBox="0 0 24 24" aria-hidden>
            <rect x="3" y="4" width="18" height="16" rx="2.5" />
            <circle cx="9" cy="10" r="1.6" />
            <path d="m4 18 5-5 3 3 3-3 5 5" />
          </svg>
          <span>{label && label !== alt ? label : 'Drop or paste a picture'}</span>
        </span>
      </div>
    );

  if (frame === 'none')
    return (
      <div className={k(crop ? 'mock mock-none mock-cropped' : 'mock mock-none')} style={look.style}>
        {screen}
      </div>
    );

  if (frame === 'phone') {
    return (
      <div className={k('mock mock-phone')} style={look.style}>
        <div className="mock-phone-notch" />
        <div className="mock-screen">{screen}</div>
      </div>
    );
  }

  if (frame === 'laptop') {
    return (
      <div className={k('mock mock-laptop')} style={look.style}>
        <div className="mock-laptop-lid">
          <div className="mock-screen">{screen}</div>
        </div>
        <div className="mock-laptop-base" />
      </div>
    );
  }

  return (
    <div className={k('mock mock-browser')} style={look.style}>
      <div className="mock-bar">
        <i />
        <i />
        <i />
        <span className="mock-url" />
      </div>
      <div className="mock-screen">{screen}</div>
    </div>
  );
}

function Skeleton({ label, compact }: { label: string; compact?: boolean }) {
  return (
    <div className={compact ? 'skel skel-compact' : 'skel'}>
      <div className="skel-nav">
        <b />
        <span />
        <span />
        <span />
      </div>
      <div className="skel-hero">
        <span className="skel-title" />
        <span className="skel-line" />
        <span className="skel-line short" />
      </div>
      <div className="skel-grid">
        <span />
        <span />
        <span />
      </div>
      <em className="skel-label">{label}</em>
    </div>
  );
}

/** The offline client file carries the scene photos it uses as data URLs (lib/exportDeck.ts). */
declare global {
  interface Window {
    __MOCKUPS?: Record<string, string>;
  }
}
const sceneSrc = (scene: DeviceScene) =>
  (typeof window !== 'undefined' && window.__MOCKUPS?.[scene.id]) || scene.src;

/** Homography taking the unit square to the quad (Heckbert), as [a, b, c, d, e, f, g, h] (i = 1). */
function squareToQuad(q: [number, number][]): number[] {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den;
  const h = (dx1 * dy3 - dx3 * dy1) / den;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}

/** Picture laid out at this width (px) before it is warped onto the screen. */
const SCREEN_W = 400;

/**
 * A photo device scene: the picture is drawn at the screen's own ratio, warped onto the screen quad
 * (CSS matrix3d, from the frame's measured size) and seen through the photo's transparent screen.
 */
function SceneMockup({
  scene,
  className,
  style,
  children,
}: {
  scene: DeviceScene;
  className: string;
  style: CSSProperties;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setSize((s) => (s && s.w === w && s.h === h ? s : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const sw = SCREEN_W;
  const sh = SCREEN_W / scene.screen;
  let transform: string | undefined;
  if (size && size.w > 0) {
    // A hair bigger than the cut-out, so no photo edge shows between picture and bezel.
    const cx = scene.quad.reduce((t, p) => t + p[0], 0) / 4;
    const cy = scene.quad.reduce((t, p) => t + p[1], 0) / 4;
    const q = scene.quad.map(([x, y]) => [(cx + (x - cx) * 1.01) * size.w, (cy + (y - cy) * 1.01) * size.h] as [number, number]);
    const [a, b, c, d, e, f, g, h] = squareToQuad(q);
    const m = [a / sw, d / sw, 0, g / sw, b / sh, e / sh, 0, h / sh, 0, 0, 1, 0, c, f, 0, 1];
    transform = `matrix3d(${m.map((v) => +v.toFixed(8)).join(',')})`;
  }
  return (
    <div ref={ref} className={className} style={{ ...style, aspectRatio: `${scene.w} / ${scene.h}` }}>
      <div
        className="scene-screen"
        style={{ width: sw, height: sh, transform, visibility: transform ? undefined : 'hidden' }}
      >
        {children}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="scene-photo" src={sceneSrc(scene)} alt="" aria-hidden draggable={false} />
    </div>
  );
}
