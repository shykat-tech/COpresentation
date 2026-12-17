'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { findNode } from './Transformer';

/** Background removal on one picture, as the editor shows it (`EditActions.work`). */
export interface CutWork {
  path: string;
  phase: 'download' | 'process' | 'reveal';
  /** 0–1 within the phase. */
  share: number;
  /** The cut-out (reveal phase): wiped in over the original so the removed parts show as see-through. */
  result?: string;
}

export const REVEAL_MS = 1300;

/** Overall bar: model download first (only the first time), then the four processing steps. */
const overall = (w: CutWork) => (w.phase === 'download' ? w.share * 0.6 : w.phase === 'process' ? 0.6 + w.share * 0.4 : 1);

/**
 * Over the picture while its background is removed: real progress (download %, processing steps), then the result
 * wiped in from left to right over a checkerboard, so you see what was taken out. Follows the picture every frame.
 */
export function CutProgress({ slideRef, work }: { slideRef: RefObject<HTMLElement | null>; work: CutWork }) {
  const ref = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const slide = slideRef.current;
      const node = slide && findNode(slide, work.path);
      const box = ref.current;
      if (slide && node && box) {
        const pic = node.querySelector('img');
        const target = pic && pic.getBoundingClientRect().width ? pic : node;
        const s = slide.getBoundingClientRect();
        const r = target.getBoundingClientRect();
        const k = slide.offsetWidth / (s.width || 1);
        box.style.left = `${(r.left - s.left) * k}px`;
        box.style.top = `${(r.top - s.top) * k}px`;
        box.style.width = `${r.width * k}px`;
        box.style.height = `${r.height * k}px`;
        box.style.opacity = '1';
        // The cut-out sits exactly like the original (same size, same fit).
        if (pic && imgRef.current) {
          const cs = getComputedStyle(pic);
          imgRef.current.style.objectFit = cs.objectFit;
          imgRef.current.style.objectPosition = cs.objectPosition;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [slideRef, work.path]);

  const pct = Math.round(overall(work) * 100);
  const label =
    work.phase === 'download'
      ? `Getting the model · ${Math.round(work.share * 100)}%`
      : work.phase === 'process'
        ? 'Removing background…'
        : 'Done';
  return (
    <div ref={ref} className={`cut-work is-${work.phase}`} aria-live="polite">
      {work.phase === 'reveal' && work.result ? (
        <div className="cut-reveal" style={{ ['--reveal' as string]: `${REVEAL_MS}ms` }}>
          <div className="cut-reveal-clip">
            <img ref={imgRef} src={work.result} alt="" />
          </div>
          <span className="cut-reveal-line" />
        </div>
      ) : (
        <>
          <div className="cut-scrim" />
          <div className="cut-status">
            <span>{label}</span>
            <span className="cut-bar">
              <span style={{ width: `${pct}%` }} />
            </span>
          </div>
        </>
      )}
    </div>
  );
}
