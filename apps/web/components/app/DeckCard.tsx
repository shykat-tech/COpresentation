'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Loader2, Trash2 } from 'lucide-react';
import type { Deck, DeckSummary } from '@pm-deck/shared';
import { Thumb } from '@/components/deck/Thumb';
import { fmtDate } from './ActivityLine';

/**
 * A deck on the dashboard: its real cover slide (the same renderer as the editor, as a still
 * picture), then title, client and who made it. The cover renders once the card is near the screen.
 */
export function DeckCard({
  deck: d,
  mine,
  busy,
  onDuplicate,
  onDelete,
}: {
  deck: DeckSummary;
  mine: boolean;
  busy: boolean;
  /** Absent: no actions (viewers, offline). */
  onDuplicate?: () => void;
  onDelete?: () => void;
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

  // Titles read "Client · Project": the client is the label above, so the title shows the project.
  const cut = d.title.indexOf(' · ');
  const project = cut > 0 && d.title.slice(cut + 3).trim() ? d.title.slice(cut + 3) : d.title;

  return (
    <div className="deck-card-wrap">
      <Link href={`/decks/${d.id}`} className="deck-card">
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
        <div className="deck-info">
          <span className="deck-client">
            {d.client.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={d.client.logo} alt="" className="deck-client-logo" />
            ) : (
              <i className="deck-client-mark" aria-hidden>
                {(d.client.name || d.title).trim().charAt(0).toUpperCase()}
              </i>
            )}
            <span>
              {d.client.name}
              {d.client.industry && <em> · {d.client.industry}</em>}
            </span>
          </span>
          <strong className="deck-title" title={d.title}>
            {project}
          </strong>
          <span className="by">
            <i className="by-avatar" aria-hidden>
              {(d.createdBy || '?').trim().charAt(0).toUpperCase()}
            </i>
            <span className="by-text">
              {mine ? 'You' : d.createdBy} · {fmtDate(d.updatedAt)}
            </span>
            {d.createdVia === 'mcp' && <em className="via-claude">Claude</em>}
          </span>
        </div>
      </Link>
      {(onDuplicate || onDelete) && (
        <div className="deck-actions">
          {busy ? (
            <span className="icon-btn" aria-label="Working">
              <Loader2 size={15} className="spin" />
            </span>
          ) : (
            <>
              {onDuplicate && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={onDuplicate}
                  aria-label={`Duplicate ${d.title}`}
                  title="Duplicate"
                >
                  <Copy size={15} />
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={onDelete}
                  aria-label={`Delete ${d.title}`}
                  title="Delete"
                >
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
