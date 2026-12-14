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
import { visibleSlides, type Deck } from '@pm-deck/shared';
import { SlideView } from '@/components/deck/SlideView';

function Player({ deck }: { deck: Deck }) {
  const slides = visibleSlides(deck);
  const fromHash = () => Math.max(0, Math.min(slides.length - 1, Number(location.hash.slice(1)) - 1 || 0));
  const [index, setIndex] = useState(fromHash);
  const [full, setFull] = useState(false);
  const touch = useRef<number | null>(null);

  const go = useCallback(
    (i: number) => {
      const n = Math.max(0, Math.min(slides.length - 1, i));
      setIndex(n);
      history.replaceState(null, '', `#${n + 1}`);
    },
    [slides.length],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) {
        e.preventDefault();
        go(index + 1);
      } else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) {
        e.preventDefault();
        go(index - 1);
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
  }, [index, go, slides.length]);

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
        if (Math.abs(dx) > 60) go(index + (dx < 0 ? 1 : -1));
        touch.current = null;
      }}
    >
      <div className="stage">
        <SlideView
          key={slide.id}
          deck={deck}
          slide={slide}
          visible={slides}
          editable={false}
          number={index + 1}
          onCommit={() => {}}
          goTo={(id) => go(slides.findIndex((s) => s.id === id))}
        />
      </div>
      <div className="present-controls">
        <button type="button" onClick={() => go(index - 1)} aria-label="Previous slide" disabled={index === 0}>
          <ChevronLeft size={18} />
        </button>
        <span>
          {index + 1} / {slides.length}
        </span>
        <button type="button" onClick={() => go(index + 1)} aria-label="Next slide" disabled={index === slides.length - 1}>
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
