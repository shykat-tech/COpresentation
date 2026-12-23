'use client';

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { SlidePicture } from '@pm-deck/shared';
import { BOX_MIN_WIDTH } from './Transformer';

/** The picture behind a slide (`Slide.bg`): over its page color, under everything else. */
export function SlidePictureLayer({ bg }: { bg: SlidePicture }) {
  if (bg.hidden) return null;
  return (
    <div className="slide-pic" aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={bg.src} alt="" draggable={false} style={{ opacity: bg.opacity ?? 1 }} />
      {bg.over?.src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={bg.over.src} alt="" draggable={false} style={{ opacity: bg.over.opacity ?? 1 }} />
      )}
    </div>
  );
}

const PAGE_W = 1280;
const PAGE_H = 720;

/**
 * A fixed page (`Slide.fixed`) for the audience: always 16:9, as large as fits, centered on its own page color.
 * Where that would be narrower than the layout holds (phones), it is laid out at 1280 x 720 and scaled down.
 */
export function FixedFit({ on, background, children }: { on: boolean; background?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    // clientWidth, not getBoundingClientRect: thumbnails sit inside a scaled box.
    const measure = () => {
      const w = Math.min(el.clientWidth, (el.clientHeight * 16) / 9);
      if (w > 0) setBox((b) => (b && Math.abs(b.w - w) < 0.5 ? b : { w, h: (w * 9) / 16 }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [on]);
  if (!on) return <>{children}</>;
  const small = !!box && box.w < BOX_MIN_WIDTH;
  const page: CSSProperties = !box
    ? { width: '100%', height: '100%' }
    : small
      ? { width: PAGE_W, height: PAGE_H, transform: `translate(-50%, -50%) scale(${box.w / PAGE_W})` }
      : { width: box.w, height: box.h };
  return (
    <div className="fixed-fit" ref={ref} style={{ background }}>
      <div className="fixed-page" style={page}>
        {children}
      </div>
    </div>
  );
}
