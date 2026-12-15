'use client';

import { memo } from 'react';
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
}

function ThumbView({ deck, slide, visible, number, width }: ThumbProps) {
  const scale = width / BASE_W;
  return (
    <div className="thumb" style={{ width, height: BASE_H * scale }} aria-hidden>
      <div className="thumb-inner" style={{ width: BASE_W, height: BASE_H, transform: `scale(${scale})` }}>
        <SlideView deck={deck} slide={slide} visible={visible} editable={false} number={number} goTo={noop} still />
      </div>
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
