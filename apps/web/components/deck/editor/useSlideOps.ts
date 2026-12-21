'use client';

import type { MutableRefObject } from 'react';
import { settingHiding, type Content, type Deck, type Slide } from '@pm-deck/shared';
import { confirmDialog } from '@/lib/dialog';

const newSlideId = (s: Slide) => `${s.id.replace(/-[a-z0-9]{5}$/, '')}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * Changes to the deck's slides: content, patches, show / hide, add, paste, duplicate, delete, reorder.
 * Anything that reads the deck first saves the open slide's pending edits (flushSlide).
 */
export function useSlideOps({
  persist,
  deckRef,
  flushSlide,
  currentId,
  open,
}: {
  persist: (change: Deck | ((d: Deck) => Deck)) => void;
  deckRef: MutableRefObject<Deck | null>;
  flushSlide: MutableRefObject<(() => void) | null>;
  /** The slide open on the canvas. */
  currentId: string | undefined;
  /** Open a slide on the canvas. */
  open: (id: string) => void;
}) {
  const commit = (slideId: string, content: Content) =>
    persist((d) => ({ ...d, slides: d.slides.map((s) => (s.id === slideId ? { ...s, content } : s)) }));
  const patchSlide = (id: string, patch: Partial<Slide>) =>
    persist((d) => ({ ...d, slides: d.slides.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
  const patchAll = (patch: Partial<Slide>) => persist((d) => ({ ...d, slides: d.slides.map((s) => ({ ...s, ...patch })) }));
  /** Show or hide a slide in the deck. Showing also turns on the deck setting that keeps it out, if any. */
  const setShown = (id: string, shown: boolean) =>
    persist((d) => {
      const slide = d.slides.find((s) => s.id === id);
      if (!slide) return d;
      const gate = shown ? settingHiding(d, slide) : null;
      return {
        ...d,
        settings: gate ? { ...d.settings, ...gate.show } : d.settings,
        slides: d.slides.map((s) => (s.id === id ? { ...s, hidden: !shown } : s)),
      };
    });

  const insertAfter = (afterId: string, slide: Slide) => {
    flushSlide.current?.();
    persist((d) => {
      const i = d.slides.findIndex((s) => s.id === afterId);
      return { ...d, slides: [...d.slides.slice(0, i + 1), slide, ...d.slides.slice(i + 1)] };
    });
    open(slide.id);
  };
  /** Put a new slide at index `at` of deck.slides and open it. */
  const insertAt = (at: number, slide: Slide) => {
    flushSlide.current?.();
    persist((d) => ({ ...d, slides: [...d.slides.slice(0, at), slide, ...d.slides.slice(at)] }));
    open(slide.id);
  };
  /** A copied slide (filmstrip Paste, any deck) after index `after`: its own id, not tied to a works-library entry. */
  const pasteAfter = (after: number, copied: Slide) => {
    // Switching that work off must not remove the copy.
    const { workId: _w, ...rest } = copied;
    insertAt(after + 1, { ...rest, id: `${copied.block}-${Math.random().toString(36).slice(2, 8)}`, hidden: false });
  };
  const duplicateSlide = (id: string) => {
    flushSlide.current?.();
    const src = deckRef.current?.slides.find((s) => s.id === id);
    if (src) insertAfter(id, { ...structuredClone(src), id: newSlideId(src), label: `${src.label} (copy)` });
  };
  const deleteSlide = async (id: string) => {
    const s = deckRef.current?.slides.find((x) => x.id === id);
    if (!s || deckRef.current!.slides.length < 2) return;
    if (!(await confirmDialog({ title: `Delete the slide “${s.label}”?`, message: 'You can bring it back from Version history.', confirmLabel: 'Delete slide' }))) return;
    flushSlide.current?.(); // before reading the deck, so the open slide's last edits are in it
    const d = deckRef.current!;
    const i = d.slides.findIndex((x) => x.id === id);
    const rest = d.slides.filter((x) => x.id !== id);
    persist({ ...d, slides: rest });
    if (id === currentId) open(rest[Math.min(i, rest.length - 1)].id);
  };
  const moveSlide = (from: number, to: number) => {
    flushSlide.current?.();
    persist((d) => {
      const slides = [...d.slides];
      const [s] = slides.splice(from, 1);
      slides.splice(Math.max(0, Math.min(slides.length, to)), 0, s);
      return { ...d, slides };
    });
  };

  return { commit, patchSlide, patchAll, setShown, insertAfter, insertAt, pasteAfter, duplicateSlide, deleteSlide, moveSlide };
}
