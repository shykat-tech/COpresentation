'use client';

import { FREE_KEY, type DeckElement } from '@pm-deck/shared';
import { useSlide } from '../context';

/** An empty canvas: everything on it is a free element (double-click to type, Insert for the rest). */
export function Blank() {
  const { editable, get } = useSlide();
  const free = (get<DeckElement[]>(FREE_KEY) as DeckElement[] | undefined) ?? [];
  return (
    <div className="b-blank">
      {editable && !free.length && (
        <p className="blank-hint" aria-hidden>
          Double-click anywhere to type · Insert adds pictures, icons and shapes
        </p>
      )}
    </div>
  );
}
