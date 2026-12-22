'use client';

import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import {
  sceneOf,
  sceneScreens,
  type DeviceScene,
  type ImageCrop,
  type ImageFx,
  type MockupFrame,
  type MockupLook,
  type ScreenPicture,
} from '@pm-deck/shared';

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
  scene: own,
  look: sceneLook,
  flipX,
  flipY,
  screens: pictures,
  content,
}: {
  /** What the (first) screen shows instead of the picture: a live page (PageEmbed). */
  content?: React.ReactNode;
  frame: MockupFrame;
  src: string;
  alt: string;
  label?: string;
  crop?: ImageCrop;
  fx?: ImageFx;
  /** The picture's own copy of a library mockup (`ImageElement.mockup`). */
  scene?: DeviceScene;
  /** How a photo mockup sits on the slide (`ImageElement.mockupLook`). */
  look?: MockupLook;
  /** Mirror left–right / upside down: the picture itself, or a mockup's device photo (its screen stays readable). */
  flipX?: boolean;
  flipY?: boolean;
  /** Pictures on a photo mockup's further screens (`ImageElement.screens`); a screen without one repeats `src`. */
  screens?: ScreenPicture[];
}) {
  const look = fxProps(fx);
  const screen = content ? (
    content
  ) : src ? (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="mock-img" loading="lazy" style={cropStyle(crop)} />
      {look.className.includes('fx-tint') && <span className="mock-tint" aria-hidden />}
    </>
  ) : (
    <Skeleton label={label ?? alt} compact={frame === 'phone'} />
  );
  const flip = [flipX && 'flip-x', flipY && 'flip-y'].filter(Boolean).join(' ');
  const k = (base: string) => [base, look.className, flip].filter(Boolean).join(' ');

  const scene = sceneOf(frame, own);
  // Further screens: their own picture, else the first one's (cover-cropped), else a skeleton.
  const extra = (scene?.more ?? []).map((sc, i) => {
    const pic = pictures?.[i]?.src || src;
    return pic ? (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={pic} alt={pictures?.[i]?.alt ?? alt} className="mock-img" loading="lazy" style={pictures?.[i]?.src ? undefined : cropStyle(crop)} />
        {look.className.includes('fx-tint') && <span className="mock-tint" aria-hidden />}
      </>
    ) : (
      <Skeleton label={label ?? alt} compact={sc.device === 'phone' || sc.device === 'watch'} />
    );
  });
  if (scene)
    return (
      <SceneMockup scene={scene} look={sceneLook} flipX={flipX} flipY={flipY} extra={extra} className={[ 'mock mock-scene', look.className].filter(Boolean).join(' ')} style={look.style}>
        {content ? (
          content
        ) : src ? (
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
  if (frame === 'none' && !src && !content)
    return (
      <div className={['mock mock-none mock-empty', flip].filter(Boolean).join(' ')}>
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

/** The fade into the slide as a CSS mask (plain CSS, so the client file matches). */
function fadeMask(look: MockupLook | undefined): CSSProperties {
  const f = look?.fade ?? 0;
  if (!f) return {};
  const pct = +(f * 100).toFixed(2);
  const lin = (dir: string) => `linear-gradient(${dir}, transparent 0%, #000 ${pct}%, #000 ${100 - pct}%, transparent 100%)`;
  if (look?.fadeShape === 'round') {
    const m = `radial-gradient(ellipse closest-side at 50% 50%, #000 ${Math.max(0, 100 - pct * 1.5).toFixed(1)}%, transparent 100%)`;
    return { maskImage: m, WebkitMaskImage: m };
  }
  if (look?.fadeShape === 'edges') {
    const m = `${lin('90deg')}, ${lin('180deg')}`;
    return { maskImage: m, WebkitMaskImage: m, maskComposite: 'intersect', WebkitMaskComposite: 'source-in' };
  }
  return { maskImage: lin('90deg'), WebkitMaskImage: lin('90deg') };
}

/**
 * Where the photo sits in the frame, in % of the frame: it covers the frame (a frame shape other than the photo's
 * crops it), zoomed, with the focus point deciding what stays in view (like object-position).
 */
function photoRect(scene: DeviceScene, look: MockupLook | undefined) {
  const frame = look?.ratio ?? scene.w / scene.h;
  const photo = scene.w / scene.h;
  const zoom = look?.zoom ?? 1;
  const w = zoom * Math.max(1, photo / frame) * 100;
  const h = zoom * Math.max(1, frame / photo) * 100;
  return { frame, w, h, left: (100 - w) * (look?.x ?? 0.5), top: (100 - h) * (look?.y ?? 0.5) };
}

/**
 * A photo device scene: the picture is drawn at the screen's own ratio, warped onto the screen quad
 * (CSS matrix3d, from the frame's measured size) and seen through the photo's transparent screen.
 * The look can crop, zoom, dim the photo and fade it into the slide.
 */
export function SceneMockup({
  scene: original,
  look,
  flipX,
  flipY,
  className,
  style,
  children,
  extra,
}: {
  scene: DeviceScene;
  look?: MockupLook;
  flipX?: boolean;
  flipY?: boolean;
  className: string;
  style: CSSProperties;
  children: React.ReactNode;
  /** What shows on the further screens (`scene.more`), in order. */
  extra?: React.ReactNode[];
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
  // A flipped photo: its screen corners mirror too, re-ordered so the screen's top-left stays top-left (the picture
  // on it isn't mirrored).
  const flipQuad = (q0: [number, number][]) => {
    let q = q0;
    if (flipX) q = [q[1], q[0], q[3], q[2]].map(([x, y]) => [1 - x, y] as [number, number]);
    if (flipY) q = [q[3], q[2], q[1], q[0]].map(([x, y]) => [x, 1 - y] as [number, number]);
    return q;
  };
  const scene = original;
  const rect = photoRect(scene, look);
  const sw = SCREEN_W;
  /** The CSS transform laying a screen-sized box onto one screen's corners. */
  const warp = (quad0: [number, number][], ratio: number): string | undefined => {
    if (!size || size.w <= 0) return undefined;
    const quad = flipQuad(quad0);
    const sh = SCREEN_W / ratio;
    // The photo's box in px; a hair bigger than the cut-out, so no photo edge shows between picture and bezel.
    const pw = (rect.w / 100) * size.w;
    const ph = (rect.h / 100) * size.h;
    const px = (rect.left / 100) * size.w;
    const py = (rect.top / 100) * size.h;
    const cx = quad.reduce((t, p) => t + p[0], 0) / 4;
    const cy = quad.reduce((t, p) => t + p[1], 0) / 4;
    const q = quad.map(([x, y]) => [px + (cx + (x - cx) * 1.01) * pw, py + (cy + (y - cy) * 1.01) * ph] as [number, number]);
    const [a, b, c, d, e, f, g, h] = squareToQuad(q);
    const m = [a / sw, d / sw, 0, g / sw, b / sh, e / sh, 0, h / sh, 0, 0, 1, 0, c, f, 0, 1];
    return `matrix3d(${m.map((v) => +v.toFixed(8)).join(',')})`;
  };
  const screens = sceneScreens(scene);
  const photoStyle: CSSProperties = {
    left: `${rect.left}%`,
    top: `${rect.top}%`,
    width: `${rect.w}%`,
    height: `${rect.h}%`,
    filter: look?.photo && look.photo !== 1 ? `brightness(${look.photo})` : undefined,
    transform: flipX || flipY ? `scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})` : undefined,
  };
  return (
    <div ref={ref} className={className} style={{ ...style, ...fadeMask(look), aspectRatio: `${rect.frame}` }}>
      {screens.map((sc, i) => {
        const transform = warp(sc.quad, sc.screen);
        return (
          <div
            key={i}
            className="scene-screen"
            data-screen={i}
            style={{ width: sw, height: SCREEN_W / sc.screen, transform, visibility: transform ? undefined : 'hidden' }}
          >
            {i === 0 ? children : extra?.[i - 1]}
          </div>
        );
      })}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="scene-photo" src={sceneSrc(scene)} alt="" aria-hidden draggable={false} style={photoStyle} />
    </div>
  );
}
