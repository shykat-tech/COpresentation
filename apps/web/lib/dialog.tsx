'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Info, Trash2 } from 'lucide-react';

/**
 * The app's own dialogs, in place of the browser's alert() / confirm(): readable, on-brand, keyboard friendly.
 *   notify({ title, message })                      → a message with OK
 *   await confirmDialog({ title, message, ... })     → true / false
 * <DialogHost /> (in the root layout) draws them one at a time.
 */
export interface DialogOptions {
  title: string;
  message?: string;
  /** error = red, danger = destructive confirm (red button), info = neutral. */
  tone?: 'info' | 'error' | 'danger';
  confirmLabel?: string;
  cancelLabel?: string;
}
interface Pending extends DialogOptions {
  id: number;
  kind: 'notice' | 'confirm';
  resolve: (ok: boolean) => void;
}

let queue: Pending[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function open(kind: Pending['kind'], o: DialogOptions): Promise<boolean> {
  // No host (e.g. the client player): fall back to the browser's own.
  if (!listeners.size) {
    const text = [o.title, o.message].filter(Boolean).join('\n\n');
    return Promise.resolve(kind === 'confirm' ? window.confirm(text) : (window.alert(text), true));
  }
  return new Promise((resolve) => {
    // The same message twice in a row is shown once.
    const last = queue[queue.length - 1];
    if (kind === 'notice' && last && last.kind === 'notice' && last.title === o.title && last.message === o.message) {
      return resolve(true);
    }
    queue = [...queue, { ...o, kind, id: ++seq, resolve }];
    emit();
  });
}

/** Set by the host while a dialog is open: what Escape / Enter do. */
let keys: ((e: KeyboardEvent) => void) | null = null;
// Registered when this module loads, before any editor shortcut, so an open dialog gets every key first and nothing
// behind it reacts (Delete, arrows, Escape deselecting…). Tab, Space and Enter on a button keep working.
if (typeof window !== 'undefined') {
  window.addEventListener(
    'keydown',
    (e) => {
      if (!keys) return;
      keys(e);
      e.stopImmediatePropagation();
    },
    true,
  );
}

export const notify = (o: DialogOptions) => open('notice', { tone: 'error', ...o });
export const confirmDialog = (o: DialogOptions) => open('confirm', { tone: 'danger', ...o });

export function DialogHost() {
  const [, setTick] = useState(0);
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const l = () => setTick((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  const cur = queue[0];
  const close = (ok: boolean) => {
    if (!cur) return;
    queue = queue.slice(1);
    cur.resolve(ok);
    emit();
  };
  useEffect(() => {
    if (!cur) return;
    const prev = document.activeElement as HTMLElement | null;
    okRef.current?.focus();
    keys = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(false);
      } else if (e.key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') {
        e.preventDefault();
        close(true);
      }
    };
    return () => {
      keys = null;
      prev?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur?.id]);
  if (!cur || typeof document === 'undefined') return null;
  const tone = cur.tone ?? 'info';
  const Icon = tone === 'danger' ? Trash2 : tone === 'error' ? AlertTriangle : Info;
  return createPortal(
    <div className="modal-backdrop app-dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && close(false)}>
      <div
        className={`modal app-dialog is-${tone}`}
        role={cur.kind === 'confirm' ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={`dlg-t-${cur.id}`}
        aria-describedby={cur.message ? `dlg-m-${cur.id}` : undefined}
      >
        <span className="app-dialog-icon" aria-hidden>
          <Icon size={20} />
        </span>
        <h2 id={`dlg-t-${cur.id}`}>{cur.title}</h2>
        {cur.message && <p id={`dlg-m-${cur.id}`}>{cur.message}</p>}
        <div className="app-dialog-acts">
          {cur.kind === 'confirm' && (
            <button type="button" className="tool-btn" onClick={() => close(false)}>
              {cur.cancelLabel ?? 'Cancel'}
            </button>
          )}
          <button
            ref={okRef}
            type="button"
            className={tone === 'danger' && cur.kind === 'confirm' ? 'danger-btn' : 'primary-btn'}
            onClick={() => close(true)}
          >
            {cur.confirmLabel ?? (cur.kind === 'confirm' ? 'OK' : 'Got it')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
