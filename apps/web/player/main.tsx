/**
 * Stand-alone deck player for the "Download for client" export.
 * Bundled by app/player/bundle/route.ts; the exported HTML file carries this script,
 * the styles and the deck JSON, so it opens offline in any browser.
 */
import '../app/globals.css';
import './fonts.css';
import { createRoot } from 'react-dom/client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Minimize2 } from 'lucide-react';
import { slideSteps, visibleSlides, type Deck } from '@pm-deck/shared';
import { PresentStage } from '@/components/deck/PresentStage';

function Player({ deck }: { deck: Deck }) {
  const slides = visibleSlides(deck);
  const fromHash = () => Math.max(0, Math.min(slides.length - 1, Number(location.hash.slice(1)) - 1 || 0));
  const [index, setIndex] = useState(fromHash);
  const [full, setFull] = useState(false);
  const touch = useRef<number | null>(null);

  /** Click steps revealed on the current slide (elements animated "on click"). */
  const [build, setBuild] = useState(0);
  const go = useCallback(
    (i: number, reveal = 0) => {
      const n = Math.max(0, Math.min(slides.length - 1, i));
      setIndex(n);
      setBuild(reveal);
      history.replaceState(null, '', `#${n + 1}`);
    },
    [slides.length],
  );
  /** Next: the slide's next click step first, then the next slide. Back: hide the last step, or the previous slide in full. */
  const next = useCallback(() => {
    const steps = slides[index] ? slideSteps(slides[index].content) : 0;
    if (build < steps) setBuild(build + 1);
    else if (index < slides.length - 1) go(index + 1);
  }, [slides, index, build, go]);
  const prev = useCallback(() => {
    if (build > 0) setBuild(build - 1);
    else if (index > 0) go(index - 1, slideSteps(slides[index - 1].content));
  }, [slides, index, build, go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) {
        e.preventDefault();
        next();
      } else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) {
        e.preventDefault();
        prev();
      } else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(slides.length - 1);
      else if (e.key === 'f') toggleFull();
    };
    const onFs = () => setFull(!!document.fullscreenElement);
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFs);
    };
  }, [index, go, next, prev, slides.length]);

  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const slide = slides[index];
  if (!slide) return null;
  return (
    <div
      className="present player"
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touch.current === null) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        if (Math.abs(dx) > 60) (dx < 0 ? next : prev)();
        touch.current = null;
      }}
    >
      <PresentStage
        deck={deck}
        slides={slides}
        index={index}
        step={build}
        goTo={(id) => go(slides.findIndex((s) => s.id === id))}
      />
      <div className="present-controls">
        <button type="button" onClick={prev} aria-label="Previous slide" disabled={index === 0 && build === 0}>
          <ChevronLeft size={18} />
        </button>
        <span>
          {index + 1} / {slides.length}
        </span>
        <button
          type="button"
          onClick={next}
          aria-label="Next slide"
          disabled={index === slides.length - 1 && build >= slideSteps(slide.content)}
        >
          <ChevronRight size={18} />
        </button>
        <button type="button" onClick={toggleFull} aria-label={full ? 'Exit full screen' : 'Full screen'}>
          {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
      </div>
    </div>
  );
}

const data = document.getElementById('deck-data')?.textContent;
const root = document.getElementById('root');
if (data && root) createRoot(root).render(<Player deck={JSON.parse(data) as Deck} />);
