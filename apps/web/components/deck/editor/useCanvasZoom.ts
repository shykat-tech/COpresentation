'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/** Canvas zoom: 1 = the slide fits the canvas; 0.5–4. Ctrl + wheel / pinch zooms around the pointer. */
export function useCanvasZoom() {
  const [zoom, setZoom] = useState(1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  /** Zooms around a point of the canvas (client px; default its center), keeping that point still. */
  const zoomTo = useCallback((z: number, at?: { x: number; y: number }) => {
    const el = scrollRef.current;
    setZoom((old) => {
      const next = Math.round(Math.min(4, Math.max(0.5, z)) * 100) / 100;
      if (el && next !== old) {
        const r = el.getBoundingClientRect();
        const px = (at?.x ?? r.left + r.width / 2) - r.left;
        const py = (at?.y ?? r.top + r.height / 2) - r.top;
        const k = next / old;
        const sx = (el.scrollLeft + px) * k - px;
        const sy = (el.scrollTop + py) * k - py;
        requestAnimationFrame(() => el.scrollTo(sx, sy));
      }
      return next;
    });
  }, []);
  // Ctrl + wheel / pinch zooms the canvas (not the page). Re-bound every render: the canvas mounts after loading.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(zoomRef.current * Math.exp(-e.deltaY * 0.0025), { x: e.clientX, y: e.clientY });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });
  /** Keyboard: Ctrl + / − steps, Ctrl 0 fits. */
  const zoomStep = useCallback((dir: 1 | -1 | 0) => {
    if (dir === 0) setZoom(1);
    else zoomTo(zoomRef.current * (dir > 0 ? 1.25 : 0.8));
  }, [zoomTo]);
  return { zoom, setZoom, zoomTo, zoomStep, scrollRef };
}
