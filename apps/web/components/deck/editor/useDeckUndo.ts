'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Deck, Slide } from '@pm-deck/shared';

/** How long "Changed 5 slides · Undo" stays up. */
const UNDO_MS = 45_000;

/** One change across several slides, as it can be taken back. */
export interface DeckChange {
  text: string;
  note?: string;
  undo?: () => void;
}

/** What changed between two states of the deck, for taking just that back later. */
interface Recorded {
  before: Deck;
  /** Slides the change altered (their old version comes back). */
  touched: Set<string>;
  /** Slides it added (they go). */
  added: Set<string>;
  theme: boolean;
  client: boolean;
  order: boolean;
}

const record = (before: Deck, after: Deck, only?: Set<string>): Recorded => {
  const old = new Map(before.slides.map((s) => [s.id, s]));
  const now = new Set(after.slides.map((s) => s.id));
  const kept = (d: Deck) => d.slides.filter((s) => old.has(s.id) && now.has(s.id)).map((s) => s.id).join('|');
  return {
    before,
    touched: new Set([...after.slides.filter((s) => old.has(s.id) && old.get(s.id) !== s && (!only || only.has(s.id))).map((s) => s.id), ...before.slides.filter((s) => !now.has(s.id)).map((s) => s.id)]),
    added: new Set(after.slides.filter((s) => !old.has(s.id) && (!only || only.has(s.id))).map((s) => s.id)),
    theme: before.theme !== after.theme,
    client: before.client !== after.client,
    order: kept(before) !== kept(after) || before.slides.some((s) => !now.has(s.id)),
  };
};

/** The deck with that change taken back; what was done since on other slides stays. */
function takeBack(deck: Deck, r: Recorded): Deck {
  const old = new Map(r.before.slides.map((s) => [s.id, s]));
  let slides: Slide[] = deck.slides.filter((s) => !r.added.has(s.id)).map((s) => (r.touched.has(s.id) ? (old.get(s.id) ?? s) : s));
  if (r.order) {
    const now = new Map(slides.map((s) => [s.id, s]));
    // The old order, with slides added since kept after the one they followed.
    const list = r.before.slides.flatMap((s) => now.get(s.id) ?? (r.touched.has(s.id) ? [s] : []));
    slides.forEach((s, i) => {
      if (old.has(s.id)) return;
      const prev = slides[i - 1];
      list.splice(prev ? list.findIndex((x) => x.id === prev.id) + 1 : 0, 0, s);
    });
    slides = list;
  }
  return { ...deck, slides, theme: r.theme ? r.before.theme : deck.theme, client: r.client ? r.before.client : deck.client };
}

/** "Changed 5 slides · Undo" after bulk edits and Ask AI on the deck. */
export function useDeckUndo(persist: (change: (d: Deck) => Deck) => void, flush: () => void) {
  const [change, setChange] = useState<DeckChange | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current);
    setChange(null);
  }, []);
  const remember = useCallback(
    /** `only`: the slides this change touched, when others may have been edited meanwhile. */
    (before: Deck, after: Deck, text: string, note?: string, only?: Set<string>) => {
      const r = record(before, after, only);
      setChange({
        text,
        note,
        undo: () => {
          flush();
          persist((d) => takeBack(d, r));
          dismiss();
        },
      });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setChange(null), UNDO_MS);
    },
    [persist, flush, dismiss],
  );
  return { change, remember, dismiss };
}
