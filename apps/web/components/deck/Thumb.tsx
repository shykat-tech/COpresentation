'use client';

import { memo, useEffect, useRef, useState } from 'react';
import type { Deck, Slide } from '@pm-deck/shared';
import { SlideView } from './SlideView';

/** Slides are laid out at this size and scaled down, so a thumbnail looks exactly like the slide. */
const BASE_W = 1280;
const BASE_H = 720;
const noop = () => {};

interface ThumbProps {
  deck: Deck;
  slide: Slide;
  visible: Slide[];
  number: number;
  /** Rendered width in px. */
  width: number;
  /** Draw it right away, on screen or not (the PDF's pages). */
  eager?: boolean;
}

function ThumbView({ deck, slide, visible, number, width, eager = false }: ThumbProps) {
  const scale = width / BASE_W;
  // A long deck has dozens of real slides in the strip (some with live demos): each is drawn once it comes near.
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(eager);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: '500px' });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  return (
    <div className="thumb" ref={ref} style={{ width, height: BASE_H * scale }} aria-hidden>
      {near && (
        <div className="thumb-inner" style={{ width: BASE_W, height: BASE_H, transform: `scale(${scale})` }}>
          <SlideView deck={deck} slide={slide} visible={visible} editable={false} number={number} goTo={noop} still />
        </div>
      )}
    </div>
  );
}

/** Re-render only when something the slide shows has changed (not on every deck save). */
export const Thumb = memo(
  ThumbView,
  (a, b) =>
    a.slide === b.slide &&
    a.number === b.number &&
    a.width === b.width &&
    a.deck.theme === b.deck.theme &&
    a.deck.client === b.deck.client &&
    a.deck.settings === b.deck.settings &&
    // The contents slide lists the visible slides.
    (a.slide.block !== 'contents' || a.visible === b.visible),
);
