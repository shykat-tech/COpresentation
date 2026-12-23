'use client';

import { useState } from 'react';
import { Copy, Undo2, X } from 'lucide-react';
import { similarName, slideType, slideTypeLabel, type Slide } from '@pm-deck/shared';
import type { SimilarOffer } from './useSimilarOffer';

/**
 * Over the canvas, after a design change on a slide that has look-alikes: "Apply to 4 other section breaks"
 * (+ "Also update the template"); on a body slide "Change all body slides too?" (the change alone). Then "Applied · Undo" for a few seconds.
 */
export function SimilarBar({ offer, slide }: { offer: SimilarOffer; slide: Slide }) {
  const [toTemplate, setToTemplate] = useState(false);
  const [busy, setBusy] = useState(false);
  /** "body slides", or on fixed pages the slide's own type: "section slides". */
  const kind = `${slideTypeLabel(slideType(slide)).toLowerCase()} slide`;

  if (offer.undo) {
    const n = offer.undo.count;
    return (
      <div className="similar-bar" role="status">
        <span className="similar-text">
          Applied to {n} {offer.undo.allBody ? (n === 1 ? kind : `${kind}s`) : similarName(slide, n)}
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
  const all = offer.bodyTargets.length;
  const run = (apply: SimilarOffer['apply']) => async () => {
    setBusy(true);
    await apply(toTemplate);
    setBusy(false);
  };
  return (
    <div className="similar-bar" role="region" aria-label="Apply this change to other slides">
      {all > 0 ? (
        <span
          className="similar-text"
          title="Only what you just changed: background, colors, style, cards, transition, and the title, subtitle and footer styles. Their words, pictures and layout stay."
        >
          Change all {kind}s too?
        </span>
      ) : (
        <span className="similar-text" title="Background, layout, positions, text styles and cards. Their words and pictures stay.">
          Same design for the {n} other {similarName(slide, n)}?
        </span>
      )}
      {offer.template && (
        <label className="similar-check" title={`Slides of this type in the template “${offer.template.title}” change too`}>
          <input type="checkbox" checked={toTemplate} onChange={(e) => setToTemplate(e.target.checked)} />
          Also update template
        </label>
      )}
      {all > 0 && (
        <button type="button" className="similar-btn is-primary" disabled={busy} onClick={run(offer.applyToBody)}>
          <Copy size={14} /> {all === 1 ? 'Yes, the other one' : `Yes, all ${all}`}
        </button>
      )}
      {n > 0 && (
        <button
          type="button"
          className={all > 0 ? 'similar-btn' : 'similar-btn is-primary'}
          disabled={busy}
          onClick={run(offer.apply)}
          title={all > 0 ? 'Slides with the same layout as this one take its whole design, positions included' : undefined}
        >
          {all > 0 ? (
            `Only the ${n} like this`
          ) : (
            <>
              <Copy size={14} /> Apply to {n}
            </>
          )}
        </button>
      )}
      {all > 0 ? (
        <button type="button" className="similar-btn" disabled={busy} onClick={offer.dismiss}>
          No, just this slide
        </button>
      ) : (
        <button type="button" className="icon-btn" onClick={offer.dismiss} aria-label="Not now" title="Not now">
          <X size={14} />
        </button>
      )}
    </div>
  );
}
