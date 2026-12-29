'use client';

import Link from 'next/link';
import type { CSSProperties, PointerEvent } from 'react';
import { DECK_STAGES, deckStage, type DeckSummary } from '@pm-deck/shared';
import { setLight } from '@/lib/appLight';
import { fmtDate } from './ActivityLine';
import { DeckCover, projectOf } from './DeckCover';

/**
 * A deck on Home: its real cover slide (the same renderer as the editor, as a still picture), the
 * client with where the pitch stands, then the project and who changed it. The cover renders once the card is near the screen.
 */
export function DeckCard({ deck: d, mine }: { deck: DeckSummary; mine: boolean }) {
  const stage = deckStage(d);
  const stageLabel = DECK_STAGES.find((s) => s.value === stage)?.label;

  const brand = d.theme?.brand.primary;
  /** The card leans toward the pointer and catches the light where it is (CSS --rx, --ry, --gx, --gy). */
  const lean = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--rx', `${((0.5 - y) * 5).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${((x - 0.5) * 6).toFixed(2)}deg`);
    el.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
  };
  const leave = (e: PointerEvent<HTMLDivElement>) => {
    for (const p of ['--rx', '--ry']) e.currentTarget.style.removeProperty(p);
    setLight(null);
  };

  return (
    <div
      className="deck-card-wrap"
      style={brand ? ({ '--glow': brand } as CSSProperties) : undefined}
      onPointerEnter={() => brand && setLight(brand)}
      onPointerMove={lean}
      onPointerLeave={leave}
      onFocus={() => brand && setLight(brand)}
      onBlur={() => setLight(null)}
    >
      <Link href={`/decks/${d.id}`} className="deck-card" aria-label={`Open ${d.title}`}>
        <DeckCover deck={d} />
      </Link>
      <div className="deck-info">
        <div className="deck-row">
          <Link href={`/decks/${d.id}`} className="deck-name" title={d.client.name}>
            {d.client.name}
          </Link>
          <span className={`deck-stage is-${stage}`}>{stageLabel}</span>
        </div>
        <span className="deck-title" title={d.title}>
          {projectOf(d)}
        </span>
        <span className="by">
          {mine ? 'You' : d.createdBy}
          {d.createdVia === 'mcp' && ' with Claude'}, {fmtDate(d.updatedAt)}
        </span>
      </div>
    </div>
  );
}

/** The shape of a card while the list loads. */
export function DeckCardSkeleton() {
  return (
    <div className="deck-card skeleton" aria-hidden>
      <div className="deck-thumb" />
      <div className="deck-info">
        <i />
        <i />
      </div>
    </div>
  );
}
