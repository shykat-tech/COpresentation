'use client';

import { useRef } from 'react';
import { ChevronLeft, ChevronRight, Minimize2, Presentation } from 'lucide-react';
import type { Deck, Slide } from '@pm-deck/shared';
import { PresentStage } from '../PresentStage';
import { PresenterView } from '../PresenterView';

/** Presenting from the editor: the deck full screen, swipe / buttons to step, the presenter view if open. */
export function PresentScreen({
  deck,
  slides,
  index,
  step,
  onStep,
  goTo,
  presenterWin,
  onOpenPresenter,
  onClosePresenter,
  onExit,
}: {
  deck: Deck;
  /** The shown slides. */
  slides: Slide[];
  index: number;
  /** Click steps revealed on the current slide. */
  step: number;
  onStep: (d: number) => void;
  goTo: (id: string) => void;
  presenterWin: Window | null;
  onOpenPresenter: () => void;
  onClosePresenter: () => void;
  onExit: () => void;
}) {
  const touch = useRef<number | null>(null);
  return (
    <div
      className="present"
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touch.current === null) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        if (Math.abs(dx) > 60) onStep(dx < 0 ? 1 : -1);
        touch.current = null;
      }}
    >
      <PresentStage deck={deck} slides={slides} index={index} step={step} goTo={goTo} />
      {presenterWin && (
        <PresenterView win={presenterWin} deck={deck} slides={slides} index={index} step={step} onStep={onStep} onClose={onClosePresenter} />
      )}
      <div className="present-controls">
        <button type="button" onClick={() => onStep(-1)} aria-label="Previous slide">
          <ChevronLeft size={18} />
        </button>
        <span>
          {index + 1} / {slides.length}
        </span>
        <button type="button" onClick={() => onStep(1)} aria-label="Next slide">
          <ChevronRight size={18} />
        </button>
        {!presenterWin && (
          <button
            type="button"
            onClick={onOpenPresenter}
            aria-label="Open presenter view"
            title="Presenter view: notes, next slide and timer in a second window"
          >
            <Presentation size={16} />
          </button>
        )}
        <button type="button" onClick={onExit} aria-label="Exit presentation">
          <Minimize2 size={16} />
        </button>
      </div>
    </div>
  );
}
