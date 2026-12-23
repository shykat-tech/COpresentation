'use client';

import { useState } from 'react';
import { Check, Copy, Undo2, X } from 'lucide-react';
import { similarName, slideType, slideTypeLabel, type Slide } from '@pm-deck/shared';
import type { SimilarOffer } from './useSimilarOffer';

/**
 * A card at the bottom center of the canvas, after a design change on a slide that has look-alikes: "Same design for
 * the 4 other section breaks?" (+ "Also update the template"); on a body slide "Change the other body slides too?" (the
 * change alone). Then "Changed 4 … · Undo" for a few seconds.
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
        <Check size={16} className="similar-done" aria-hidden />
        <span className="similar-text">
          Changed {n} {offer.undo.allBody ? (n === 1 ? kind : `${kind}s`) : similarName(slide, n)}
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
  const count = all || n;
  const run = (apply: SimilarOffer['apply']) => async () => {
    setBusy(true);
    await apply(toTemplate);
    setBusy(false);
  };
  return (
    <div className="similar-bar similar-ask" role="region" aria-label="Apply this change to other slides">
      <span className="similar-icon" aria-hidden>
        <Copy size={17} />
      </span>
      <div className="similar-words">
        <strong>
          {all > 0
            ? `Change the other ${all === 1 ? kind : `${kind}s`} too?`
            : `Same design for the ${n === 1 ? '' : `${n} `}other ${similarName(slide, n)}?`}
        </strong>
        <span>{all > 0 ? 'Only what you just changed. Words, pictures and layout stay.' : 'Background, layout and text styles. Words and pictures stay.'}</span>
        {offer.template && (
          <label className="similar-check" title="Slides of this type in the template change too">
            <input type="checkbox" checked={toTemplate} onChange={(e) => setToTemplate(e.target.checked)} />
            Also update the template “{offer.template.title}”
          </label>
        )}
      </div>
      <div className="similar-actions">
        <button type="button" className="similar-btn" disabled={busy} onClick={offer.dismiss}>
          Just this one
        </button>
        {all > 0 && n > 0 && (
          <button
            type="button"
            className="similar-btn"
            disabled={busy}
            onClick={run(offer.apply)}
            title="Slides with the same layout as this one take its whole design, positions included"
          >
            Only the {n === 1 ? 'one' : n} like this
          </button>
        )}
        <button type="button" className="similar-btn is-primary" disabled={busy} onClick={run(all > 0 ? offer.applyToBody : offer.apply)}>
          {count === 1 ? 'Change 1 slide' : `Change all ${count}`}
        </button>
      </div>
    </div>
  );
}
