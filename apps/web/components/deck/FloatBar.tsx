'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

/** Space between the selection and the bar, px. */
const GAP = 10;
/** Extra room above a selection that has the rotate handle on top. */
const HANDLE = 26;
/** Keep this far from the canvas edges, px. */
const EDGE = 6;

/**
 * The selection's own tool bar, floating over it on the canvas (a portal into `.stage-frame`, like Ask AI and the
 * rulers). Above the selection, below it when there is no room, inside its top when neither fits; kept inside the
 * canvas. Hidden while the selection is dragged, resized or rotated, while a selection box is drawn, and when the
 * selection is scrolled out of view. Pop-ups open upward when the bar sits low, and shift left to stay on the canvas.
 * Placed every frame by writing styles directly (no React state), so it follows zoom, scroll and live edits.
 */
export function FloatBar({
  slideRef,
  path,
  children,
}: {
  slideRef: RefObject<HTMLElement | null>;
  /** The selected element or card (its `data-path`), the fallback when there is no selection frame (crop mode). */
  path: string | null;
  children: ReactNode;
}) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => setHost(slideRef.current?.closest<HTMLElement>('.stage-frame') ?? null), [slideRef]);

  useLayoutEffect(() => {
    if (!host) return;
    let raf = 0;
    let last = '';
    const place = () => {
      raf = requestAnimationFrame(place);
      const bar = barRef.current;
      const slide = slideRef.current;
      if (!bar || !slide) return;
      const busy = slide.querySelector('.xf.is-move, .xf.is-resize, .xf.is-rotate, .marquee');
      const target =
        slide.querySelector<HTMLElement>('.xf-box') ??
        (path ? slide.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`) : null);
      const h = host.getBoundingClientRect();
      const r = target?.getBoundingClientRect();
      const out = !r || r.bottom < h.top + EDGE || r.top > h.bottom - EDGE || r.width + r.height === 0;
      if (busy || out) {
        if (last !== 'hidden') {
          bar.classList.add('is-away');
          last = 'hidden';
        }
        return;
      }
      const bw = bar.offsetWidth;
      const bh = bar.offsetHeight;
      const handle = target?.querySelector('.xf-rot') ? HANDLE : 0;
      let top = r.top - h.top - bh - GAP - handle;
      let where = 'above';
      if (top < EDGE) {
        top = r.bottom - h.top + GAP;
        where = 'below';
        if (top + bh > h.height - EDGE) {
          top = Math.max(EDGE, r.top - h.top + EDGE);
          where = 'inside';
        }
      }
      const left = Math.round(Math.min(Math.max(EDGE, r.left - h.left + r.width / 2 - bw / 2), Math.max(EDGE, h.width - bw - EDGE)));
      top = Math.round(top);
      // Low on the canvas: pop-ups open upward so they aren't cut off at the bottom.
      const up = top + bh / 2 > h.height * 0.55;
      const key = `${left},${top},${where},${up}`;
      if (key === last) return;
      last = key;
      bar.classList.remove('is-away');
      bar.style.transform = `translate(${left}px, ${top}px)`;
      bar.dataset.at = where;
      bar.classList.toggle('pops-up', up);
    };
    place();
    return () => cancelAnimationFrame(raf);
  }, [host, slideRef, path]);

  // A pop-up that would stick out past the canvas's right edge moves left (toggle doesn't bubble: capture it).
  useEffect(() => {
    const bar = barRef.current;
    if (!bar || !host) return;
    const onToggle = (e: Event) => {
      const d = e.target as HTMLDetailsElement;
      if (!(d instanceof HTMLDetailsElement) || !d.open) return;
      const panel = d.querySelector<HTMLElement>(':scope > .box-controls, :scope > .pop-panel');
      if (!panel) return;
      panel.style.translate = '';
      const p = panel.getBoundingClientRect();
      const h = host.getBoundingClientRect();
      // As far left as it needs, but never past the canvas's left edge.
      const shift = Math.min(p.right - (h.right - EDGE), p.left - (h.left + EDGE));
      if (shift > 0) panel.style.translate = `${-shift}px 0`;
    };
    bar.addEventListener('toggle', onToggle, true);
    return () => bar.removeEventListener('toggle', onToggle, true);
  }, [host]);

  if (!host) return null;
  return createPortal(
    <div
      className="editbar float-bar is-away"
      ref={barRef}
      role="toolbar"
      aria-label="Selection tools"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    host,
  );
}
