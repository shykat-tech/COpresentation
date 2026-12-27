'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { mergeDecks, normalizeDeck, sampleDeck, type Deck } from '@pm-deck/shared';
import { api, Unreachable } from '@/lib/api';

export type SaveStatus = 'loading' | 'saved' | 'saving' | 'offline' | 'error';

/** Deck changes are sent this long after the last one. */
const SAVE_DELAY_MS = 600;

/**
 * The open deck and its saving: load, autosave (one PUT at a time, debounced), flush, merge with a teammate's save,
 * restore. Without the API the sample deck opens offline and nothing is sent.
 */
export function useDeckStore(deckId: string, canEdit: boolean) {
  const [deck, setDeck] = useState<Deck | null>(null);
  const [status, setStatus] = useState<SaveStatus>('loading');
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  /** Latest deck, for saves and callbacks that outlive a render. */
  const deckRef = useRef<Deck | null>(null);
  const offline = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Unsent changes exist. */
  const pending = useRef(false);
  /** Saves run one after another, so the server never gets an older deck after a newer one. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  /** The deck as last agreed with the server (loaded, saved, or pulled from a teammate): the base of a merge. */
  const baseRef = useRef<Deck | null>(null);
  /** A teammate saved since we last synced: merge their deck in before our next save. */
  const remoteNewer = useRef(false);
  /** Tells teammates we saved (set from useDeckLive). */
  const announceRef = useRef<() => void>(() => {});
  const saveNowRef = useRef<() => void>(() => {});
  const statusRef = useRef<SaveStatus>('loading');
  statusRef.current = status;
  /** Saves the open slide's edits into the deck right away (set by SlideView). */
  const flushSlide = useRef<(() => void) | null>(null);

  // ---------- load ----------
  useEffect(() => {
    api
      .getDeck(deckId)
      .then((d) => {
        const n = normalizeDeck(d);
        deckRef.current = n;
        baseRef.current = n;
        setDeck(n);
        setStatus('saved');
      })
      .catch(() => {
        offline.current = true;
        const n = structuredClone(sampleDeck);
        deckRef.current = n;
        setDeck(n);
        setStatus('offline');
      });
  }, [deckId]);

  // ---------- autosave ----------
  const saveNow = useCallback((): Promise<void> => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (!pending.current || offline.current || !deckRef.current) return queue.current;
    pending.current = false;
    queue.current = queue.current
      .then(async () => {
        let snapshot = deckRef.current!;
        // A teammate saved meanwhile: keep their changes to slides we didn't touch.
        if (remoteNewer.current && baseRef.current) {
          remoteNewer.current = false;
          const theirs = normalizeDeck(await api.getDeck(deckId));
          snapshot = mergeDecks(baseRef.current, snapshot, theirs);
          deckRef.current = snapshot;
          setDeck(snapshot);
        }
        await api.saveDeck(snapshot);
        baseRef.current = snapshot;
        announceRef.current();
      })
      .then(() => {
        if (!pending.current) {
          setStatus('saved');
          setSavedAt(new Date());
        }
      })
      .catch((err) => {
        pending.current = true; // retried with the next change or flush
        setStatus('error');
        // The server couldn't be reached (restarting, connection lost): keep trying by itself.
        if (err instanceof Unreachable) {
          if (saveTimer.current) clearTimeout(saveTimer.current);
          saveTimer.current = setTimeout(() => saveNowRef.current(), 5000);
        }
      });
    return queue.current;
  }, [deckId]);
  saveNowRef.current = saveNow;

  /** Apply a change to the deck and schedule a save. */
  const persist = useCallback(
    (change: Deck | ((d: Deck) => Deck)) => {
      const cur = deckRef.current;
      if (!cur || !canEdit) return;
      const next = typeof change === 'function' ? change(cur) : change;
      deckRef.current = next;
      setDeck(next);
      if (offline.current) return;
      pending.current = true;
      setStatus('saving');
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(saveNow, SAVE_DELAY_MS);
    },
    [saveNow, canEdit],
  );

  /** Everything typed so far, saved to the server. */
  const flushAll = useCallback(async () => {
    (document.activeElement as HTMLElement | null)?.blur?.(); // ends typing in a text
    flushSlide.current?.();
    await saveNow();
  }, [saveNow]);

  // Warn before closing the tab with unsaved changes; save when the tab is hidden.
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      flushSlide.current?.();
      if (pending.current) {
        saveNow();
        e.preventDefault();
      }
    };
    const onHide = () => document.visibilityState === 'hidden' && flushAll();
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [flushAll, saveNow]);

  // ---------- live editing ----------
  /** A teammate saved: take their deck when idle, otherwise merge it in at our next save. */
  const pullRemote = useCallback(async () => {
    const idle = () => !pending.current && statusRef.current !== 'saving';
    if (!idle()) {
      remoteNewer.current = true;
      return;
    }
    try {
      const theirs = normalizeDeck(await api.getDeck(deckId));
      // Started editing while it loaded: merge at the next save instead.
      if (!idle()) {
        remoteNewer.current = true;
        return;
      }
      remoteNewer.current = false;
      deckRef.current = theirs;
      baseRef.current = theirs;
      setDeck(theirs);
    } catch {
      remoteNewer.current = true;
    }
  }, [deckId]);

  /** The open slide has edits on their way (SlideView's own debounce): show "Saving…". */
  const markPending = useCallback(() => {
    if (!offline.current) setStatus('saving');
  }, []);

  /** Version history restored a deck (the server already has it). */
  const restored = useCallback((d: Deck) => {
    deckRef.current = d;
    pending.current = false;
    setDeck(d);
    setStatus('saved');
    setSavedAt(new Date());
  }, []);

  return { deck, status, savedAt, deckRef, flushSlide, announceRef, persist, flushAll, pullRemote, markPending, restored };
}
