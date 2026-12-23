'use client';

import type { MutableRefObject } from 'react';
import { settingHiding, type Content, type Deck, type Slide } from '@pm-deck/shared';
import { notify } from '@/lib/dialog';
import { useUndo } from '@/lib/undo';
import { patched, withBackground } from './patched';
import { putSlidesBack } from './takeBack';

export const newSlideId = (s: Slide) => `${s.id.replace(/-[a-z0-9]{5}$/, '')}-${Math.random().toString(36).slice(2, 7)}`;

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
  const undo = useUndo();
  const commit = (slideId: string, content: Content) =>
    persist((d) => ({ ...d, slides: d.slides.map((s) => (s.id === slideId ? { ...s, content } : s)) }));
  const patchSlide = (id: string, patch: Partial<Slide>) => {
    const has = deckRef.current?.slides.find((s) => s.id === id);
    patchMany([id], patch);
    const now = deckRef.current?.slides.find((s) => s.id === id);
    if (!has || !now) return;
    const back = (fn: (s: Slide) => Slide) => () => {
      flushSlide.current?.();
      persist((d) => ({ ...d, slides: d.slides.map((s) => (s.id === id ? fn(s) : s)) }));
    };
    if ('section' in patch && patch.section === undefined && has.section !== undefined)
      undo.offer(`Removed the section “${has.section || 'Section'}”`, back((s) => ({ ...s, section: has.section })));
    // Without its picture a fixed page also turns its blacks and whites: those come back with it, unless edited since.
    if ('bg' in patch && !patch.bg && has.bg)
      undo.offer('Removed the background picture', back((s) => ({ ...s, bg: has.bg, ...(s.content === now.content ? { content: has.content } : {}) })));
  };
  /** "Deleted … · Undo" for slides that just left the deck. */
  const offerSlides = (before: Deck, gone: string[], text: string, reopen?: string) => {
    undo.offer(text, () => {
      flushSlide.current?.();
      persist((d) => putSlidesBack(d, before, gone));
      if (reopen) open(reopen);
    });
  };
  /** A change from the deck panel: what it takes out of the deck (a case study's slides, the client's logo, a brand color) can come back. */
  const changeDeck = (change: Deck | ((d: Deck) => Deck)) => {
    const before = deckRef.current;
    persist(change);
    const after = deckRef.current;
    if (!before || !after) return;
    const gone = before.slides.filter((s) => !after.slides.some((x) => x.id === s.id)).map((s) => s.id);
    if (gone.length) offerSlides(before, gone, `Took out ${gone.length === 1 ? 'a slide' : `${gone.length} slides`}`);
    const { logo } = before.client;
    if (logo && !after.client.logo) undo.offer('Removed the client logo', () => persist((d) => ({ ...d, client: { ...d.client, logo } })));
    for (const key of ['secondary', 'neutral'] as const) {
      const color = before.theme.brand[key];
      if (color && !after.theme.brand[key])
        undo.offer(`Removed the ${key} color`, () => persist((d) => ({ ...d, theme: { ...d.theme, brand: { ...d.theme.brand, [key]: color } } })));
    }
  };
  /** The background slide `id` shows, on every slide of the deck. */
  const backgroundOnAll = (id: string) => {
    flushSlide.current?.();
    persist((d) => {
      const from = d.slides.find((s) => s.id === id);
      return from ? { ...d, slides: d.slides.map((s) => withBackground(d, from, s)) } : d;
    });
  };
  /** One change on several slides. A fixed page's texts follow its page color (`patched`). */
  const patchMany = (ids: string[], patch: Partial<Slide>) => {
    if ('surface' in patch || 'surfaceColor' in patch || 'bg' in patch) flushSlide.current?.();
    const set = new Set(ids);
    persist((d) => ({ ...d, slides: d.slides.map((s) => (set.has(s.id) ? patched(d, s, patch) : s)) }));
  };
  /** Show or hide a slide in the deck. Showing also turns on the deck setting that keeps it out, if any. */
  const setShown = (id: string | string[], shown: boolean) =>
    persist((d) =>
      [id].flat().reduce((cur, one) => {
        const slide = cur.slides.find((s) => s.id === one);
        if (!slide) return cur;
        const gate = shown ? settingHiding(cur, slide) : null;
        return {
          ...cur,
          settings: gate ? { ...cur.settings, ...gate.show } : cur.settings,
          slides: cur.slides.map((s) => (s.id === one ? { ...s, hidden: !shown } : s)),
        };
      }, d),
    );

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
  const deleteSlide = (id: string) => {
    const s = deckRef.current?.slides.find((x) => x.id === id);
    if (!s || deckRef.current!.slides.length < 2) return;
    flushSlide.current?.(); // before reading the deck, so the open slide's last edits are in it
    const d = deckRef.current!;
    const i = d.slides.findIndex((x) => x.id === id);
    const rest = d.slides.filter((x) => x.id !== id);
    persist({ ...d, slides: rest });
    if (id === currentId) open(rest[Math.min(i, rest.length - 1)].id);
    offerSlides(d, [id], `Deleted the slide “${s.label}”`, id);
  };
  /** Copies of several slides, together after the last of them. */
  const duplicateSlides = (ids: string[]) => {
    flushSlide.current?.();
    const d = deckRef.current;
    if (!d) return;
    const src = d.slides.filter((s) => ids.includes(s.id));
    if (!src.length) return;
    const copies = src.map((s) => ({ ...structuredClone(s), id: newSlideId(s), label: `${s.label} (copy)` }));
    const at = d.slides.indexOf(src[src.length - 1]) + 1;
    persist({ ...d, slides: [...d.slides.slice(0, at), ...copies, ...d.slides.slice(at)] });
    open(copies[0].id);
  };
  const deleteSlides = (ids: string[]) => {
    const list = deckRef.current?.slides.filter((s) => ids.includes(s.id)) ?? [];
    if (!list.length) return;
    if (list.length >= deckRef.current!.slides.length) {
      void notify({ title: 'A deck needs at least one slide', message: 'Leave one slide out of the selection.' });
      return;
    }
    flushSlide.current?.();
    const d = deckRef.current!;
    const rest = d.slides.filter((s) => !ids.includes(s.id));
    const at = d.slides.findIndex((s) => s.id === currentId);
    persist({ ...d, slides: rest });
    if (currentId && ids.includes(currentId)) open(rest[Math.min(Math.max(at, 0), rest.length - 1)].id);
    offerSlides(d, list.map((s) => s.id), `Deleted ${list.length} slides`, currentId && ids.includes(currentId) ? currentId : undefined);
  };
  /** Move several slides together, in their order, so they start before the slide now at `to` (deck.slides indexes). */
  const moveSlides = (ids: string[], to: number) => {
    flushSlide.current?.();
    persist((d) => {
      const moving = d.slides.filter((s) => ids.includes(s.id));
      const before = d.slides.slice(0, to).filter((s) => !ids.includes(s.id)).length;
      const rest = d.slides.filter((s) => !ids.includes(s.id));
      return { ...d, slides: [...rest.slice(0, before), ...moving, ...rest.slice(before)] };
    });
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

  return { undo, changeDeck, commit, patchSlide, patchMany, duplicateSlides, deleteSlides, moveSlides, backgroundOnAll, setShown, insertAfter, insertAt, pasteAfter, duplicateSlide, deleteSlide, moveSlide };
}
