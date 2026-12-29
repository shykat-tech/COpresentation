'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { deckSummary, sampleDeck, type DeckStage, type DeckSummary } from '@pm-deck/shared';
import { api } from './api';
import { deleteLater, useKept } from './deleteLater';
import { confirmDialog } from './dialog';

/** The list of decks with what can be done to one (Home and the Decks page). */
export function useDecks() {
  const router = useRouter();
  const [all, setDecks] = useState<DeckSummary[] | null>(null);
  const decks = useKept('deck', all);
  /** The server couldn't be reached: the built-in sample deck stands in. */
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    api
      .listDecks()
      .then((list) => {
        setDecks(list);
        setOffline(false);
      })
      .catch(() => {
        // A list already on screen stays.
        setDecks((cur) => {
          if (!cur) setOffline(true);
          return cur ?? [deckSummary(sampleDeck)];
        });
      });
  }, []);
  useEffect(reload, [reload]);

  const duplicate = async (d: DeckSummary) => {
    setBusy(d.id);
    setError(null);
    try {
      const copy = await api.duplicateDeck(d.id);
      router.push(`/decks/${copy.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  };

  const remove = async (d: DeckSummary) => {
    if (!(await confirmDialog({ title: `Delete “${d.title}”?`, message: 'The deck goes with its history, comments and share links. You get 10 seconds to undo.', confirmLabel: 'Delete deck' }))) return;
    deleteLater({ kind: 'deck', id: d.id, path: `/decks/${d.id}`, text: `Deleted “${d.title}”` });
  };

  /** Shows at once; goes back if the server says no. */
  const setStage = async (d: DeckSummary, stage: DeckStage) => {
    const put = (value: DeckSummary['settings']) => setDecks((list) => list && list.map((x) => (x.id === d.id ? { ...x, settings: value } : x)));
    setError(null);
    if (d.settings) put({ ...d.settings, stage: stage === 'draft' ? undefined : stage });
    try {
      await api.setStage(d.id, stage);
    } catch (err) {
      put(d.settings);
      setError((err as Error).message);
    }
  };

  return { decks, offline, busy, error, reload, duplicate, remove, setStage };
}
