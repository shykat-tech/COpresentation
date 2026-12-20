'use client';

import { useState } from 'react';
import { PenLine, Sparkles } from 'lucide-react';
import { CUSTOM_ART_MAX, LINEART_NAMES, type CustomArt, type LineArtElement, type LineArtName } from '@pm-deck/shared';
import { LineArt, LINEART_LABELS } from './LineArt';
import { LineArtDialog } from './LineArtDialog';
import { cls } from './elements';

/** The line art selected on the canvas, and how to change it (one undo step per change). */
export interface ArtSelection {
  path: string;
  el: LineArtElement;
  set: (el: LineArtElement) => void;
}

/**
 * Right panel → Line art (shown while a line drawing is selected): pick a built-in drawing or one of the deck's own,
 * or make / edit one (AI, SVG, or a prompt for your own AI).
 */
export function LineArtPanel({
  sel,
  arts = [],
  onArts,
  accent,
}: {
  sel: ArtSelection;
  arts?: CustomArt[];
  onArts: (arts: CustomArt[]) => void;
  accent: string;
}) {
  const { el, set } = sel;
  const [dialog, setDialog] = useState<{ edit?: CustomArt } | null>(null);
  const builtIn = (name: LineArtName) => {
    const { art: _own, ...rest } = el;
    set({ ...rest, name });
  };
  return (
    <div className="art-panel" data-setting="line-art">
      <div className="art-panel-acts">
        <button type="button" className="tool-btn art-make" onClick={() => setDialog({})}>
          <Sparkles size={14} /> Make your own…
        </button>
        {el.art && (
          <button type="button" className="tool-btn" onClick={() => setDialog({ edit: el.art })} title="Change this drawing (AI or SVG)">
            <PenLine size={14} /> Edit
          </button>
        )}
      </div>
      {arts.length > 0 && (
        <>
          <h4 className="pgroup-title">This deck</h4>
          <div className="art-grid">
            {arts.map((a) => (
              <button
                key={a.id}
                type="button"
                className={cls('art-tile', el.art?.id === a.id && 'on')}
                onClick={() => set({ ...el, art: a })}
                title={a.name}
                aria-pressed={el.art?.id === a.id}
              >
                <LineArt name={el.name} art={a} />
                <span>{a.name}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <h4 className="pgroup-title">Drawings</h4>
      <div className="art-grid">
        {LINEART_NAMES.map((n) => (
          <button
            key={n}
            type="button"
            className={cls('art-tile', !el.art && el.name === n && 'on')}
            onClick={() => builtIn(n)}
            title={LINEART_LABELS[n]}
            aria-pressed={!el.art && el.name === n}
          >
            <LineArt name={n} />
            <span>{LINEART_LABELS[n]}</span>
          </button>
        ))}
      </div>
      {dialog && (
        <LineArtDialog
          art={dialog.edit}
          accent={accent}
          onClose={() => setDialog(null)}
          onSave={(art) => {
            const at = arts.findIndex((a) => a.id === art.id);
            onArts(at < 0 ? [...arts, art].slice(-CUSTOM_ART_MAX) : arts.map((a, i) => (i === at ? art : a)));
            set({ ...el, art });
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}
