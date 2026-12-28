'use client';

import { useCallback, useState, type MutableRefObject } from 'react';
import { replaceDeck, visibleSlides, type Deck } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { useImport } from '@/lib/useImport';

/**
 * "Replace the deck": a new design (HTML, PDF, zip) read by the importer takes this deck's place. The API only reads the
 * file; the swap happens here, on the deck as it is at that moment, so edits made while it was read are in the version
 * kept before it. Lives in the editor, not the dialog: the dialog can be closed (or the deck presented) meanwhile.
 */
export function useReplaceDeck({
  deckRef,
  persist,
  flushAll,
  flushOpen,
  undo,
  open: openSlide,
  settle,
}: {
  deckRef: MutableRefObject<Deck | null>;
  persist: (change: Deck | ((d: Deck) => Deck)) => void;
  flushAll: () => Promise<void>;
  /** Saves the open slide's pending edits into the deck. */
  flushOpen: () => void;
  undo: { offer: (text: string, onUndo: () => void) => unknown; clear: () => void };
  /** Open a slide on the canvas. */
  open: (id: string) => void;
  /** End what still works on the old slides (Ask AI, its undo, the picked slides). */
  settle: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const file = useImport(false);
  const { reset: resetFile, working } = file;

  const reset = useCallback(() => {
    resetFile();
    setFailed(null);
  }, [resetFile]);
  const close = useCallback(() => {
    if (busy) return;
    setOpen(false);
    // Being read: carry on. Otherwise the next time starts with a new file.
    if (!working) reset();
  }, [busy, working, reset]);

  const apply = async () => {
    const incoming = file.job?.deck;
    if (!incoming || !deckRef.current || busy) return;
    setBusy(true);
    setFailed(null);
    try {
      await flushAll();
      await api.saveVersion(deckRef.current.id, `Before replacing it with ${file.fileName}`.slice(0, 80));
      settle();
      flushOpen();
      const before = deckRef.current;
      const next = replaceDeck(before, incoming);
      undo.clear();
      persist(next);
      openSlide((visibleSlides(next)[0] ?? next.slides[0]).id);
      undo.offer('Replaced the whole deck', () => {
        flushOpen();
        persist(before);
        openSlide((visibleSlides(before)[0] ?? before.slides[0]).id);
      });
      setOpen(false);
      reset();
    } catch (err) {
      setFailed(`The deck was not replaced. ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return { ...file, error: failed ?? file.error, reset, open, setOpen, close, busy, apply };
}

export type ReplaceState = ReturnType<typeof useReplaceDeck>;
