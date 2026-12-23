'use client';

import { AlertCircle, Check, CloudOff, Loader2 } from 'lucide-react';
import type { SaveStatus } from './useDeckStore';

/** The save state in the top bar (and on PhoneDeck): Saving… / Not saved · Retry / Offline / Saved. */
export function SaveState({ status, savedAt, onRetry }: { status: SaveStatus; savedAt: Date | null; onRetry: () => void }) {
  if (status === 'saving')
    return (
      <span className="save-state is-saving">
        <Loader2 size={13} className="spin" /> Saving…
      </span>
    );
  if (status === 'error')
    return (
      <button type="button" className="save-state is-error" onClick={onRetry} title="Try saving again">
        <AlertCircle size={13} /> Not saved · Retry
      </button>
    );
  if (status === 'offline')
    return (
      <span className="save-state is-offline" title="The API is offline: changes stay in this tab">
        <CloudOff size={13} /> Offline
      </span>
    );
  return (
    <span className="save-state is-saved" title={savedAt ? `Last saved at ${savedAt.toLocaleTimeString()}` : 'All changes saved'}>
      <Check size={13} /> <span>Saved</span>
    </span>
  );
}
