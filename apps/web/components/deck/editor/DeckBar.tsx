'use client';

import { Loader2, Square, Undo2, X } from 'lucide-react';
import type { DeckAiRun } from './useDeckAi';
import type { DeckChange } from './useDeckUndo';

/** Bottom left over the canvas: Ask AI's progress on the deck, then "Changed 12 slides · Undo" (bulk edits too). */
export function DeckBar({ run, onStop, change, onDismiss }: { run: DeckAiRun | null; onStop: () => void; change: DeckChange | null; onDismiss: () => void }) {
  if (run) {
    const pct = run.phase === 'plan' ? 4 : Math.round(((run.done + run.working.length * 0.4) / Math.max(1, run.total)) * 100);
    return (
      <div className="similar-bar deck-bar" role="status">
        <Loader2 size={15} className="spin" />
        <span className="similar-text">{run.phase === 'plan' ? 'Ask AI is planning the change…' : `Ask AI is rewriting slides: ${run.done} of ${run.total} done`}</span>
        <button type="button" className="similar-btn" onClick={onStop}>
          <Square size={11} /> Stop
        </button>
        <i className="deck-bar-fill" style={{ width: `${pct}%` }} aria-hidden />
      </div>
    );
  }
  if (!change) return null;
  return (
    <div className="similar-bar deck-bar" role="status">
      <span className="similar-text">{change.text}</span>
      {change.undo && (
        <button type="button" className="similar-btn" onClick={change.undo}>
          <Undo2 size={14} /> Undo
        </button>
      )}
      <button type="button" className="icon-btn" onClick={onDismiss} aria-label="Close" title="Close">
        <X size={14} />
      </button>
      {change.note && <p className="deck-bar-note">{change.note}</p>}
    </div>
  );
}
