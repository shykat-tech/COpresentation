'use client';

import { useState } from 'react';
import { Copy, Undo2, X } from 'lucide-react';
import { similarName, type Slide } from '@pm-deck/shared';
import type { SimilarOffer } from './useSimilarOffer';

/**
 * Over the canvas, after a design change on a slide that has look-alikes: "Apply to 4 other section breaks"
 * (+ "Also update the template"), then "Applied · Undo" for a few seconds.
 */
export function SimilarBar({ offer, slide }: { offer: SimilarOffer; slide: Slide }) {
  const [toTemplate, setToTemplate] = useState(false);
  const [busy, setBusy] = useState(false);

  if (offer.undo) {
    const n = offer.undo.count;
    return (
      <div className="similar-bar" role="status">
        <span className="similar-text">
          Applied to {n} {similarName(slide, n)}
        </span>
        <button type="button" className="similar-btn" onClick={offer.undoApply}>
          <Undo2 size={14} /> Undo
        </button>
        <button type="button" className="icon-btn" onClick={offer.dismiss} aria-label="Close" title="Close">
          <X size={14} />
        </button>
      </div>
    );
  }
  if (!offer.open) return null;
  const n = offer.targets.length;
  return (
    <div className="similar-bar" role="region" aria-label="Apply this design to similar slides">
      <span className="similar-text" title="Background, layout, positions, text styles and cards. Their words and pictures stay.">
        Same design for the {n} other {similarName(slide, n)}?
      </span>
      {offer.template && (
        <label className="similar-check" title={`Slides of this type in the template “${offer.template.title}” change too`}>
          <input type="checkbox" checked={toTemplate} onChange={(e) => setToTemplate(e.target.checked)} />
          Also update template
        </label>
      )}
      <button
        type="button"
        className="similar-btn is-primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await offer.apply(toTemplate);
          setBusy(false);
        }}
      >
        <Copy size={14} /> Apply to {n}
      </button>
      <button type="button" className="icon-btn" onClick={offer.dismiss} aria-label="Not now" title="Not now">
        <X size={14} />
      </button>
    </div>
  );
}
