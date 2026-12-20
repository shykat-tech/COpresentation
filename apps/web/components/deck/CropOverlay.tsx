'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { ImageCrop, ImageElement } from '@pm-deck/shared';
import { findNode } from './Transformer';

export const DEFAULT_CROP: ImageCrop = { x: 0.5, y: 0, zoom: 1 };
export const MAX_ZOOM = 4;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const round = (v: number) => Math.round(v * 1000) / 1000;

export function cleanCrop(c: ImageCrop): ImageCrop {
  return { x: round(clamp01(c.x)), y: round(clamp01(c.y)), zoom: round(Math.min(MAX_ZOOM, Math.max(1, c.zoom))) };
}

type Corner = 'nw' | 'ne' | 'sw' | 'se';
const CORNERS: Corner[] = ['nw', 'ne', 'sw', 'se'];

interface Geo {
  /** The frame (what stays visible), in slide pixels. */
  fx: number;
  fy: number;
  fw: number;
  fh: number;
  /** The whole picture at the current crop, relative to the frame. */
  ix: number;
  iy: number;
  iw: number;
  ih: number;
}

/** Where the whole picture sits for a crop: cover-fit, then zoom around the focus point. */
function geometry(frame: DOMRect, slide: DOMRect, natW: number, natH: number, c: ImageCrop): Geo {
  const W = frame.width;
  const H = frame.height;
  const s = Math.max(W / natW, H / natH) * c.zoom;
  const iw = natW * s;
  const ih = natH * s;
  return {
    fx: frame.left - slide.left,
    fy: frame.top - slide.top,
    fw: W,
    fh: H,
    ix: c.x * (W - iw),
    iy: c.y * (H - ih),
    iw,
    ih,
  };
}

/**
 * Crop mode for one image: drag the picture inside its frame, scroll or drag a corner to zoom (arrows / + − in
 * SlideView nudge it). The part
 * outside the frame shows faded so you can see what is cut off. Click outside, Enter or
 * Esc to finish.
 */
export function CropOverlay({
  slideRef,
  path,
  element,
  onStart,
  onLive,
  onDone,
}: {
  slideRef: React.RefObject<HTMLElement | null>;
  path: string;
  element: ImageElement;
  /** Before the first change of a gesture (one undo step per gesture). */
  onStart: () => void;
  onLive: (el: ImageElement) => void;
  onDone: () => void;
}) {
  const crop = element.crop ?? DEFAULT_CROP;
  // Flipped pictures show mirrored; a photo mockup flips its device, not the picture on the screen.
  const onScreen = element.frame.startsWith('scene:');
  const mirror = { x: !onScreen && !!element.flipX, y: !onScreen && !!element.flipY };
  const [geo, setGeo] = useState<Geo | null>(null);
  const cropRef = useRef(crop);
  cropRef.current = crop;
  const elRef = useRef(element);
  elRef.current = element;
  const surface = useRef<HTMLDivElement>(null);

  const img = useCallback(() => {
    const slide = slideRef.current;
    const node = slide && findNode(slide, path);
    return node?.querySelector<HTMLImageElement>('.mock-img') ?? null;
  }, [slideRef, path]);

  // The frame is the picture's container: the picture's own rect includes the zoom transform.
  const remeasure = useCallback(() => {
    const slide = slideRef.current;
    const pic = img();
    const next =
      slide && pic && pic.naturalWidth
        ? geometry(
            (pic.parentElement ?? pic).getBoundingClientRect(),
            slide.getBoundingClientRect(),
            pic.naturalWidth,
            pic.naturalHeight,
            cropRef.current,
          )
        : null;
    // Only store a change (this runs after every render).
    setGeo((prev) => {
      if (!prev || !next) return next;
      const same = (Object.keys(next) as (keyof Geo)[]).every((k) => Math.abs(prev[k] - next[k]) < 0.25);
      return same ? prev : next;
    });
  }, [slideRef, img]);

  // The frame's rect doesn't change with the crop (only the picture inside it), but measure after
  // every render anyway: layout can shift while the edit bar or panels change.
  useLayoutEffect(() => {
    const pic = img();
    if (pic && !pic.complete) pic.addEventListener('load', remeasure, { once: true });
    remeasure();
  });
  useEffect(() => {
    window.addEventListener('resize', remeasure);
    return () => window.removeEventListener('resize', remeasure);
  }, [remeasure]);

  const set = useCallback((next: ImageCrop) => onLive({ ...elRef.current, crop: cleanCrop(next) }), [onLive]);

  // Wheel zooms (needs a non-passive listener to stop the page from scrolling).
  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    let idle: number | undefined;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (idle === undefined) onStart();
      window.clearTimeout(idle);
      idle = window.setTimeout(() => (idle = undefined), 400);
      const c = cropRef.current;
      set({ ...c, zoom: c.zoom * Math.exp(-e.deltaY * 0.0015) });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [geo !== null, onStart, set]); // eslint-disable-line react-hooks/exhaustive-deps

  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!geo || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const start = { x: e.clientX, y: e.clientY, crop: cropRef.current };
    // A flipped picture moves the other way under the pointer.
    // How far the picture overflows the frame: dragging it the full overflow moves the focus 0 → 1.
    const overX = geo.iw - geo.fw;
    const overY = geo.ih - geo.fh;
    let started = false;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - start.x) * (mirror.x ? -1 : 1);
      const dy = (ev.clientY - start.y) * (mirror.y ? -1 : 1);
      if (!started) {
        if (Math.abs(dx) + Math.abs(dy) < 2) return;
        started = true;
        onStart();
      }
      set({
        ...start.crop,
        x: overX > 0.5 ? start.crop.x - dx / overX : start.crop.x,
        y: overY > 0.5 ? start.crop.y - dy / overY : start.crop.y,
      });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /** Drag a corner of the whole picture: zoom, the opposite corner stays where it is (as far as the frame allows). */
  const resize = (corner: Corner) => (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (!geo || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const g = geo;
    const c0 = cropRef.current;
    const base = g.iw / c0.zoom;
    const ratio = g.ih / g.iw;
    const right = corner === 'ne' || corner === 'se';
    const bottom = corner === 'sw' || corner === 'se';
    const ax = right ? g.ix : g.ix + g.iw;
    const ay = bottom ? g.iy : g.iy + g.ih;
    const start = { x: e.clientX, y: e.clientY };
    let started = false;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - start.x) * (mirror.x ? -1 : 1);
      const dy = (ev.clientY - start.y) * (mirror.y ? -1 : 1);
      if (!started) {
        if (Math.abs(dx) + Math.abs(dy) < 2) return;
        started = true;
        onStart();
      }
      // How much wider the picture gets: the drag along the corner's diagonal, from both axes.
      const grow = ((right ? dx : -dx) + (bottom ? dy : -dy) / ratio) / 2;
      const zoom = Math.min(MAX_ZOOM, Math.max(1, (g.iw + grow) / base));
      const w = base * zoom;
      const h = w * ratio;
      const nx = right ? ax : ax - w;
      const ny = bottom ? ay : ay - h;
      set({
        zoom,
        x: Math.abs(g.fw - w) > 0.5 ? nx / (g.fw - w) : c0.x,
        y: Math.abs(g.fh - h) > 0.5 ? ny / (g.fh - h) : c0.y,
      });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  if (!geo) return null;
  const { fx, fy, fw, fh, ix, iy, iw, ih } = geo;
  // Fade only the part outside the frame: a polygon with the frame cut out (even-odd).
  const hole = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${-ix}px ${-iy}px, ${-ix + fw}px ${-iy}px, ${-ix + fw}px ${-iy + fh}px, ${-ix}px ${-iy + fh}px, ${-ix}px ${-iy}px)`;

  return (
    <div
      className="crop-layer"
      onPointerDown={(e) => {
        e.stopPropagation();
        onDone();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="crop-frame"
        style={{
          left: fx,
          top: fy,
          width: fw,
          height: fh,
          transform: mirror.x || mirror.y ? `scale(${mirror.x ? -1 : 1}, ${mirror.y ? -1 : 1})` : undefined,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="crop-ghost"
          src={element.src}
          alt=""
          style={{ left: ix, top: iy, width: iw, height: ih, clipPath: hole }}
        />
        <div
          ref={surface}
          className="crop-surface"
          style={{ left: Math.min(0, ix), top: Math.min(0, iy), width: Math.max(fw, iw), height: Math.max(fh, ih) }}
          onPointerDown={drag}
          title="Drag to move the picture · scroll to zoom"
        />
        {CORNERS.map((c) => (
          <span
            key={c}
            className={`crop-handle is-${c}`}
            style={{ left: c === 'nw' || c === 'sw' ? ix : ix + iw, top: c === 'nw' || c === 'ne' ? iy : iy + ih }}
            onPointerDown={resize(c)}
            title="Drag to zoom"
          />
        ))}
        <span className="crop-edge" aria-hidden>
          <i />
          <i />
          <i />
          <i />
        </span>
      </div>
    </div>
  );
}
