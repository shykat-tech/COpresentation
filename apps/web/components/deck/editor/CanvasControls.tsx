'use client';

import { ChevronLeft, ChevronRight, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';

/** Zoom buttons in the canvas's bottom left corner: out, Fit / %, in. */
export function ZoomControl({ zoom, zoomTo, onFit }: { zoom: number; zoomTo: (z: number) => void; onFit: () => void }) {
  return (
    <div className="zoom-ctl" role="group" aria-label="Zoom">
      <button type="button" onClick={() => zoomTo(zoom * 0.8)} disabled={zoom <= 0.5} aria-label="Zoom out" title="Zoom out (Ctrl −)">
        <ZoomOut size={15} />
      </button>
      <button type="button" className="zoom-val" onClick={onFit} title="Fit the slide (Ctrl 0)">
        {zoom === 1 ? 'Fit' : `${Math.round(zoom * 100)}%`}
      </button>
      <button type="button" onClick={() => zoomTo(zoom * 1.25)} disabled={zoom >= 4} aria-label="Zoom in" title="Zoom in (Ctrl +)">
        <ZoomIn size={15} />
      </button>
    </div>
  );
}

/** Under the canvas: previous / n of N / next, and present from here. */
export function StageNav({
  index,
  total,
  onStep,
  onPresent,
}: {
  index: number;
  total: number;
  onStep: (d: number) => void;
  onPresent: () => void;
}) {
  return (
    <div className="stage-nav">
      <button type="button" className="icon-btn" onClick={() => onStep(-1)} aria-label="Previous slide">
        <ChevronLeft size={18} />
      </button>
      <span>
        {index + 1} / {total}
      </span>
      <button type="button" className="icon-btn" onClick={() => onStep(1)} aria-label="Next slide">
        <ChevronRight size={18} />
      </button>
      <button type="button" className="icon-btn" onClick={onPresent} aria-label="Present full screen">
        <Maximize2 size={16} />
      </button>
    </div>
  );
}
