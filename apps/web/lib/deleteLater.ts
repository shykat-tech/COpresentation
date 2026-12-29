'use client';

import { useEffect, useMemo, useState } from 'react';
import { API_URL, api } from './api';
import { notify } from './dialog';
import { accessToken } from './session';
import { undoToast } from './undo';

/**
 * Deleting something the API stores: it leaves every list at once (`useKept`), an Undo shows for 10 seconds, and only
 * then the API deletes it. Leaving the page counts as "time up", so a delete is never lost half way.
 */
export type DeletedKind = 'deck' | 'template' | 'reference' | 'mockup' | 'kit' | 'comment' | 'link' | 'work' | 'logo' | 'option' | 'agent';

const gone = new Set<string>();
const waiting = new Map<string, { path: string; token: string | null }>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function deleteLater({ kind, id, path, text, onDone }: { kind: DeletedKind; id: string; path: string; text: string; onDone?: () => void }) {
  const key = `${kind}:${id}`;
  if (gone.has(key)) return;
  gone.add(key);
  waiting.set(key, { path, token: null });
  // Ready for leaving the page, when there is no time left to ask for it.
  void accessToken().then((token) => {
    const w = waiting.get(key);
    if (w) w.token = token;
  });
  emit();
  const back = () => {
    waiting.delete(key);
    gone.delete(key);
    emit();
  };
  undoToast({
    text,
    onUndo: back,
    onEnd: () => {
      if (!waiting.delete(key)) return;
      api.remove(path).then(onDone, (e: Error & { status?: number }) => {
        // Someone else deleted it meanwhile: that is what was asked for.
        if (e.status === 404) return onDone?.();
        back();
        void notify({ title: 'Couldn’t delete that', message: e.message });
      });
    },
  });
}

/** Something deleted earlier in this tab exists again (a removed template brought back): lists show it. */
export function cameBack(kind: DeletedKind, id: string) {
  if (gone.delete(`${kind}:${id}`)) emit();
}

if (typeof window !== 'undefined') {
  let sent = false;
  window.addEventListener('pagehide', () => {
    sent ||= waiting.size > 0;
    for (const { path, token } of waiting.values())
      void fetch(`${API_URL}${path}`, { method: 'DELETE', keepalive: true, headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => undefined);
    waiting.clear();
  });
  // Back to a page the browser kept: its Undo is over, so show what is really there.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && sent) window.location.reload();
  });
}

/** A list without what was just deleted (it comes back on Undo). */
export function useKept<T extends { id: string }>(kind: DeletedKind, list: T[]): T[];
export function useKept<T extends { id: string }>(kind: DeletedKind, list: T[] | null): T[] | null;
export function useKept<T extends { id: string }>(kind: DeletedKind, list: T[] | null): T[] | null {
  const [n, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((x) => x + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (list && gone.size ? list.filter((x) => !gone.has(`${kind}:${x.id}`)) : list), [kind, list, n]);
}
