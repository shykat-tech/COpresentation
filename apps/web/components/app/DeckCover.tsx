'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Deck, DeckSummary } from '@pm-deck/shared';
import { Thumb } from '@/components/deck/Thumb';

/** A deck holding only its cover: enough for the slide renderer. */
export function coverDeckOf(d: DeckSummary): Deck | null {
  if (!d.cover || !d.theme || !d.settings) return null;
  return {
    id: d.id,
    title: d.title,
    client: d.client,
    createdBy: d.createdBy,
    createdVia: d.createdVia,
    updatedAt: d.updatedAt,
    theme: d.theme,
    settings: d.settings,
    slides: [d.cover],
  };
}

/** Titles read "Client · Project": where the client has its own line, the title shows the project. */
export function projectOf(d: DeckSummary): string {
  const cut = d.title.indexOf(' · ');
  return (cut > 0 && d.title.slice(cut + 3).trim()) || d.title;
}

/**
 * A deck's real cover slide, as wide as its box (the same renderer as the editor, as a still picture). Drawn once the box
 * is near the screen; decks without a cover show the client's logo or name.
 */
export function DeckCover({ deck: d }: { deck: DeckSummary }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: '400px' });
    io.observe(el);
    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, []);
  const deck = useMemo(() => coverDeckOf(d), [d]);
  return (
    <div className="deck-thumb" ref={box}>
      {deck ? (
        near && width > 0 && <Thumb deck={deck} slide={deck.slides[0]} visible={deck.slides} number={1} width={width} eager />
      ) : d.client.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={d.client.logo} alt={`${d.client.name} logo`} className="deck-thumb-logo" />
      ) : (
        <span>{d.client.name}</span>
      )}
      {d.slideCount ? <span className="deck-count-pill">{d.slideCount} slides</span> : null}
    </div>
  );
}
