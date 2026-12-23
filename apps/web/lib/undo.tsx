'use client';

import { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';

/**
 * "Deleted … · Undo": every delete in the app offers its undo here for UNDO_MS (10 s, with a countdown).
 * undoToast(...) only shows it: what it takes back is up to the caller. Things stored by the API go through
 * deleteLater() (lib/deleteLater.ts), which deletes for real when the time is up. <UndoHost /> (root layout) draws them.
 */
export const UNDO_MS = 10_000;

interface Toast {
  id: number;
  text: string;
  until: number;
  onUndo: () => void;
  /** Time up, or closed with ×: the delete stands. */
  onEnd?: () => void;
}

let toasts: Toast[] = [];
let seq = 0;
const timers = new Map<number, number>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const take = (id: number): Toast | undefined => {
  const t = toasts.find((x) => x.id === id);
  if (!t) return undefined;
  window.clearTimeout(timers.get(id));
  timers.delete(id);
  toasts = toasts.filter((x) => x.id !== id);
  emit();
  return t;
};

/** Show an undo for 10 seconds. Returns a function that closes it (the delete stands). */
export function undoToast(o: { text: string; onUndo: () => void; onEnd?: () => void }): () => void {
  const id = ++seq;
  const end = () => take(id)?.onEnd?.();
  toasts = [...toasts, { ...o, id, until: Date.now() + UNDO_MS }];
  timers.set(id, window.setTimeout(end, UNDO_MS));
  emit();
  return end;
}

export function UndoHost() {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  const any = toasts.length > 0;
  useEffect(() => {
    if (!any) return;
    const t = window.setInterval(() => tick((n) => n + 1), 250);
    return () => window.clearInterval(t);
  }, [any]);
  return (
    <div className="undo-host" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="undo-toast">
          <Trash2 size={14} aria-hidden />
          <span className="undo-text">{t.text}</span>
          <button type="button" className="undo-btn" onClick={() => take(t.id)?.onUndo()}>
            Undo <b aria-hidden>{Math.max(1, Math.ceil((t.until - Date.now()) / 1000))}</b>
          </button>
          <button type="button" className="icon-btn" onClick={() => take(t.id)?.onEnd?.()} title="Close" aria-label="Close">
            <X size={14} />
          </button>
          <i className="undo-left" style={{ animationDuration: `${UNDO_MS}ms` }} aria-hidden />
        </div>
      ))}
    </div>
  );
}

/**
 * Undo for deletes that live in a screen's own state (the open deck, an unsaved form). Its toasts close with the
 * screen, or with `clear()`; `offer` returns a function that closes one.
 */
export function useUndo() {
  const [api] = useState(() => {
    let open: (() => void)[] = [];
    return {
      offer: (text: string, onUndo: () => void) => {
        const close = undoToast({ text, onUndo });
        open.push(close);
        return close;
      },
      clear: () => {
        open.forEach((close) => close());
        open = [];
      },
    };
  });
  useEffect(() => api.clear, [api]);
  return api;
}
