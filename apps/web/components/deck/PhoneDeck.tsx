'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Monitor, Play, Share2 } from 'lucide-react';
import type { Deck, Slide } from '@pm-deck/shared';
import { StageAmbient } from './StageAmbient';
import { Thumb } from './Thumb';

/**
 * The deck on a phone (below 760px): the canvas editor needs a wider screen, so a phone gets the slides
 * as they look on a big screen, one under another; tapping one presents from there. Share stays here.
 */
export function PhoneDeck({
  deck,
  slides,
  saveState,
  onPresent,
  onShare,
}: {
  deck: Deck;
  /** The slides the audience sees, in order. */
  slides: Slide[];
  saveState?: ReactNode;
  onPresent: (slideId?: string) => void;
  onShare: () => void;
}) {
  const list = useRef<HTMLOListElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="phone-deck">
      {slides[0] && <StageAmbient deck={deck} slide={slides[0]} />}
      <header className="phone-bar">
        <Link href="/decks" className="icon-btn" aria-label="All decks">
          <ArrowLeft size={18} />
        </Link>
        <div className="phone-title">
          <strong>{deck.title}</strong>
          <span>
            {slides.length} slides {saveState}
          </span>
        </div>
        <button type="button" className="icon-btn" onClick={onShare} aria-label="Share" title="Share">
          <Share2 size={17} />
        </button>
        <button type="button" className="primary-btn" onClick={() => onPresent(slides[0]?.id)}>
          <Play size={14} /> Present
        </button>
      </header>
      <p className="phone-note">
        <Monitor size={15} />
        <span>Editing needs a tablet or a computer. Here you can check the slides and present them.</span>
      </p>
      <ol className="phone-slides" ref={list}>
        {slides.map((s, i) => (
          <li key={s.id}>
            {/* the preview holds the slide's own buttons, so the tap target is laid over it, not around it */}
            <div className="phone-slide">
              <LazyThumb deck={deck} slide={s} visible={slides} number={i + 1} width={width} />
              <span className="phone-slide-name">
                <em>{i + 1}</em> {s.label}
              </span>
              <button
                type="button"
                className="phone-slide-hit"
                onClick={() => onPresent(s.id)}
                aria-label={`Present from slide ${i + 1}: ${s.label}`}
              />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** A slide preview drawn once it comes near the screen (a long deck stays light). */
function LazyThumb(props: { deck: Deck; slide: Slide; visible: Slide[]; number: number; width: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div className="phone-thumb" ref={box}>
      {near && props.width > 0 && <Thumb {...props} eager />}
    </div>
  );
}
