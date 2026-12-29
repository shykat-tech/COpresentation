'use client';

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { Deck, Slide } from '@pm-deck/shared';
import { copyStyles } from '@/lib/popup';
import { stillsReady } from './sceneStill';
import { Thumb } from './Thumb';

/**
 * PDF export: every shown slide at 1280 × 720, one per page, in a pop-up that opens the browser's print dialog
 * ("Save as PDF"). Live scenes print as their still frames; click animations print fully revealed.
 */
export function PrintDeck({
  deck,
  slides,
  win,
  onDone,
}: {
  deck: Deck;
  slides: Slide[];
  win: Window;
  onDone: () => void;
}) {
  useEffect(() => {
    const doc = win.document;
    doc.title = `${deck.title}.pdf`;
    copyStyles(win);
    const page = doc.createElement('style');
    page.setAttribute('data-copied-style', '');
    page.textContent = `@page { size: 1280px 720px; margin: 0; }
      html, body { margin: 0; background: #111; }
      * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }`;
    doc.head.appendChild(page);
    let cancelled = false;
    const done = () => !cancelled && onDone();
    win.addEventListener('afterprint', done);
    win.addEventListener('pagehide', done);
    // Print once fonts and pictures are in.
    (async () => {
      await new Promise((r) => setTimeout(r, 300));
      await doc.fonts?.ready;
      // the pages' background scenes, drawn as pictures
      await Promise.race([stillsReady(), new Promise((r) => setTimeout(r, 20000))]);
      const imgs = [...doc.images].filter((i) => !i.complete);
      await Promise.race([
        Promise.all(
          imgs.map(
            (i) =>
              new Promise((r) => {
                i.addEventListener('load', r, { once: true });
                i.addEventListener('error', r, { once: true });
              }),
          ),
        ),
        new Promise((r) => setTimeout(r, 8000)),
      ]);
      await new Promise((r) => setTimeout(r, 400));
      if (!cancelled && !win.closed) {
        win.focus();
        win.print();
      }
    })();
    return () => {
      cancelled = true;
      win.removeEventListener('afterprint', done);
      win.removeEventListener('pagehide', done);
    };
  }, [win, deck.title, onDone]);

  return createPortal(
    <div className="print-deck">
      <div className="print-hint">Preparing {slides.length} slides… In the print dialog choose “Save as PDF”.</div>
      {slides.map((s, i) => (
        <section className="print-page" key={s.id}>
          <Thumb deck={deck} slide={s} visible={slides} number={i + 1} width={1280} eager />
        </section>
      ))}
    </div>,
    win.document.body,
  );
}
