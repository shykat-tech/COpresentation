'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { BookOpenCheck, Copy, Loader2, Trash2 } from 'lucide-react';
import { DECK_STAGES, deckStage, type Deck, type DeckStage, type DeckSummary } from '@pm-deck/shared';
import { Thumb } from '@/components/deck/Thumb';
import { setLight } from '@/lib/appLight';
import { fmtDate } from './ActivityLine';

/**
 * A deck on Home and the Decks page: its real cover slide (the same renderer as the editor, as a still picture), the
 * client with where the pitch stands, then the project and who changed it. The cover renders once the card is near the screen.
 */
export function DeckCard({
  deck: d,
  mine,
  busy = false,
  onDuplicate,
  onDelete,
  onStage,
}: {
  deck: DeckSummary;
  mine: boolean;
  busy?: boolean;
  /** Absent: no actions (viewers, offline, Home). */
  onDuplicate?: () => void;
  onDelete?: () => void;
  onStage?: (stage: DeckStage) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: '400px' });
    io.observe(el);
    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  // A deck holding only its cover: enough for the slide renderer.
  const coverDeck = useMemo<Deck | null>(
    () =>
      d.cover && d.theme && d.settings
        ? {
            id: d.id,
            title: d.title,
            client: d.client,
            createdBy: d.createdBy,
            createdVia: d.createdVia,
            updatedAt: d.updatedAt,
            theme: d.theme,
            settings: d.settings,
            slides: [d.cover],
          }
        : null,
    [d],
  );

  // Titles read "Client · Project": the client has its own line, so the title shows the project.
  const cut = d.title.indexOf(' · ');
  const project = cut > 0 && d.title.slice(cut + 3).trim() ? d.title.slice(cut + 3) : d.title;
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
        <div className="deck-thumb" ref={box}>
          {coverDeck && d.cover && near && width > 0 ? (
            <Thumb deck={coverDeck} slide={d.cover} visible={coverDeck.slides} number={1} width={width} eager />
          ) : coverDeck ? null : d.client.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={d.client.logo} alt={`${d.client.name} logo`} className="deck-thumb-logo" />
          ) : (
            <span>{d.client.name}</span>
          )}
          {d.slideCount ? <span className="deck-count-pill">{d.slideCount} slides</span> : null}
        </div>
      </Link>
      <div className="deck-info">
        <div className="deck-row">
          <Link href={`/decks/${d.id}`} className="deck-name" title={d.client.name}>
            {d.client.name}
          </Link>
          {onStage ? (
            <select className={`deck-stage is-${stage}`} value={stage} onChange={(e) => onStage(e.target.value as DeckStage)} aria-label={`Where the pitch for ${d.client.name} stands`}>
              {DECK_STAGES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          ) : (
            <span className={`deck-stage is-${stage}`}>{stageLabel}</span>
          )}
        </div>
        <span className="deck-title" title={d.title}>
          {project}
        </span>
        <span className="by">
          {mine ? 'You' : d.createdBy}
          {d.createdVia === 'mcp' && ' with Claude'}, {fmtDate(d.updatedAt)}
        </span>
      </div>
      {(onDuplicate || onDelete) && (
        <div className="deck-actions">
          {busy ? (
            <span className="icon-btn" aria-label="Working">
              <Loader2 size={15} className="spin" />
            </span>
          ) : (
            <>
              <Link href={`/decks/${d.id}/views`} className="icon-btn" aria-label={`Who read ${d.title}`} title="Who read it">
                <BookOpenCheck size={15} />
              </Link>
              {onDuplicate && (
                <button type="button" className="icon-btn" onClick={onDuplicate} aria-label={`Duplicate ${d.title}`} title="Duplicate">
                  <Copy size={15} />
                </button>
              )}
              {onDelete && (
                <button type="button" className="icon-btn" onClick={onDelete} aria-label={`Delete ${d.title}`} title="Delete">
                  <Trash2 size={15} />
                </button>
              )}
            </>
          )}
        </div>
      )}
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
