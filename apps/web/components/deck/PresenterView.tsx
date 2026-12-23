'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Minus, Pause, Play, Plus, RotateCcw, X } from 'lucide-react';
import { slideSteps, type Deck, type Slide } from '@pm-deck/shared';
import { Thumb } from './Thumb';
import { copyStyles, openPopup } from '@/lib/popup';

/**
 * Presenter view: a second window with the current and next slide, speaker notes, a timer and the clock.
 * The window is a React portal: it shares the editor's state, so changing slide here changes it on the
 * audience screen and the other way round. Styles are copied from the editor's document.
 */
export function PresenterView({
  deck,
  slides,
  index,
  step,
  onStep,
  onClose,
  win,
}: {
  deck: Deck;
  /** The shown slides, in order. */
  slides: Slide[];
  index: number;
  /** Click steps revealed on the current slide. */
  step: number;
  onStep: (d: number) => void;
  onClose: () => void;
  win: Window;
}) {
  const [size, setSize] = useState({ w: win.innerWidth, h: win.innerHeight });
  const [start, setStart] = useState(() => Date.now());
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [fontSize, setFontSize] = useState(20);
  const stepRef = useRef(onStep);
  stepRef.current = onStep;

  // Styles, size, keys and closing of the presenter window.
  useEffect(() => {
    const doc = win.document;
    doc.title = `Presenter · ${deck.title}`;
    doc.documentElement.style.background = '#08080a';
    copyStyles(win);
    const onResize = () => setSize({ w: win.innerWidth, h: win.innerHeight });
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) {
        e.preventDefault();
        stepRef.current(1);
      } else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) {
        e.preventDefault();
        stepRef.current(-1);
      }
    };
    const onUnload = () => onClose();
    win.addEventListener('resize', onResize);
    win.addEventListener('keydown', onKey);
    win.addEventListener('pagehide', onUnload);
    return () => {
      win.removeEventListener('resize', onResize);
      win.removeEventListener('keydown', onKey);
      win.removeEventListener('pagehide', onUnload);
    };
  }, [win, deck.title, onClose]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const current = slides[index];
  const next = slides[index + 1];
  const steps = current ? slideSteps(current.content) : 0;
  const elapsed = Math.max(0, (pausedAt ?? now) - start);
  const togglePause = () => {
    if (pausedAt === null) setPausedAt(Date.now());
    else {
      setStart((s) => s + (Date.now() - pausedAt));
      setPausedAt(null);
    }
  };

  // Current slide gets ~62% of the width; the side column holds the next slide and the notes.
  const side = Math.max(260, Math.min(460, size.w * 0.3));
  const mainW = Math.max(320, Math.min(size.w - side - 72, (size.h - 150) * (16 / 9)));

  return createPortal(
    <div className="presenter" style={{ fontFamily: 'var(--font-ui)' }}>
      <header className="presenter-top">
        <div className="presenter-timer">
          <span className={pausedAt !== null ? 'is-paused' : undefined}>{clock(elapsed)}</span>
          <button type="button" onClick={togglePause} title={pausedAt === null ? 'Pause timer' : 'Resume timer'}>
            {pausedAt === null ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <button
            type="button"
            onClick={() => {
              setStart(Date.now());
              setPausedAt(null);
            }}
            title="Restart timer"
          >
            <RotateCcw size={15} />
          </button>
        </div>
        <div className="presenter-count">
          Slide <strong>{index + 1}</strong> of {slides.length}
          {steps > 0 && (
            <em>
              · click {step} of {steps}
            </em>
          )}
        </div>
        <div className="presenter-clock">
          {new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          <button type="button" onClick={onClose} title="Close presenter view">
            <X size={16} />
          </button>
        </div>
      </header>

      <main className="presenter-main">
        <section className="presenter-current">
          {current && (
            <Thumb deck={deck} slide={current} visible={slides} number={index + 1} width={Math.round(mainW)} eager />
          )}
          <div className="presenter-nav">
            <button type="button" onClick={() => onStep(-1)} aria-label="Previous">
              <ChevronLeft size={20} /> Back
            </button>
            <button type="button" className="is-next" onClick={() => onStep(1)} aria-label="Next">
              Next <ChevronRight size={20} />
            </button>
          </div>
        </section>
        <aside className="presenter-side" style={{ width: side }}>
          <div className="presenter-label">Up next</div>
          {next ? (
            <Thumb deck={deck} slide={next} visible={slides} number={index + 2} width={Math.round(side)} eager />
          ) : (
            <div className="presenter-end" style={{ height: (side * 9) / 16 }}>
              End of the deck
            </div>
          )}
          <div className="presenter-label presenter-notes-head">
            Notes
            <span>
              <button type="button" onClick={() => setFontSize((f) => Math.max(14, f - 2))} aria-label="Smaller notes">
                <Minus size={14} />
              </button>
              <button type="button" onClick={() => setFontSize((f) => Math.min(40, f + 2))} aria-label="Bigger notes">
                <Plus size={14} />
              </button>
            </span>
          </div>
          <div className="presenter-notes" style={{ fontSize }}>
            {current?.notes?.trim() ? current.notes : <span className="is-empty">No notes for this slide.</span>}
          </div>
        </aside>
      </main>
    </div>,
    win.document.body,
  );
}

function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

/** Opens (or reuses) the presenter window. Call from a click: browsers block pop-ups otherwise. */
export const openPresenterWindow = () => openPopup('copresentation-presenter');
