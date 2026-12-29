'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BookOpenCheck, Copy, Loader2, Trash2 } from 'lucide-react';
import { DECK_STAGES, deckStage, type ClientRead, type DeckStage, type DeckSummary } from '@pm-deck/shared';
import { useRoomLight } from '@/lib/useRoomLight';
import { dayOf, readFor } from '@/lib/readTime';
import { fmtDate } from './ActivityLine';
import { coverDeckOf, DeckCover, projectOf } from './DeckCover';

export interface DeckIndexProps {
  decks: DeckSummary[];
  /** What clients read, for the line under the cover; null = not known. */
  reads: ClientRead[] | null;
  isMine: (d: DeckSummary) => boolean;
  busy: string | null;
  /** Absent: no actions (viewers). */
  onDuplicate?: (d: DeckSummary) => void;
  onDelete?: (d: DeckSummary) => void;
  onStage?: (d: DeckSummary, stage: DeckStage) => void;
}

/**
 * The Decks page as an index: the clients' names in a list, and beside it the cover of the one pointed at (or reached with
 * Tab), large. The light behind the page flows in that cover's colors. Narrow windows have no room beside the list: there
 * every row shows its own small cover.
 */
export function DeckIndex({ decks, reads, isMine, busy, onDuplicate, onDelete, onStage }: DeckIndexProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const now = decks.find((d) => d.id === picked) ?? decks[0];
  /** A short wait, so passing over the list doesn't flick through every cover. */
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(wait.current), []);
  const point = (id: string) => {
    clearTimeout(wait.current);
    wait.current = setTimeout(() => setPicked(id), 80);
  };
  const front = useMemo(() => (now ? coverDeckOf(now) : null), [now]);
  useRoomLight(front, front?.slides[0]);
  /** One soft light behind the picked row, which slides to the next one (--y, --h). */
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const place = () => {
      const row = el.querySelector<HTMLElement>('.dx-row.on');
      if (!row) return;
      el.style.setProperty('--y', `${row.offsetTop}px`);
      el.style.setProperty('--h', `${row.offsetHeight}px`);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [now, decks]);
  if (!now) return null;

  return (
    <div className="dx">
      <ul className="dx-list" ref={list} onPointerLeave={() => clearTimeout(wait.current)}>
        {decks.map((d) => {
          const stage = deckStage(d);
          return (
            <li
              key={d.id}
              className={d === now ? 'dx-row on' : 'dx-row'}
              onPointerEnter={(e) => e.pointerType === 'mouse' && point(d.id)}
              onFocus={() => {
                clearTimeout(wait.current);
                setPicked(d.id);
              }}
            >
              <div className="dx-mini" aria-hidden>
                <DeckCover deck={d} />
              </div>
              <Link href={`/decks/${d.id}`} className="dx-name">
                <ArrowRight className="dx-go" strokeWidth={1.25} aria-hidden />
                <b>{d.client.name}</b>
                <span>{projectOf(d)}</span>
              </Link>
              {onStage ? (
                <select className={`deck-stage is-${stage}`} value={stage} onChange={(e) => onStage(d, e.target.value as DeckStage)} aria-label={`Where the pitch for ${d.client.name} stands`}>
                  {DECK_STAGES.map((s) => (
                    <option key={s.value} value={s.value} className={`is-${s.value}`}>
                      {s.label}
                    </option>
                  ))}
                </select>
              ) : (
                <span className={`deck-stage is-${stage}`}>{DECK_STAGES.find((s) => s.value === stage)?.label}</span>
              )}
              <div className="dx-end">
                <time dateTime={d.updatedAt} title={fmtDate(d.updatedAt)}>
                  {dayOf(d.updatedAt)}
                </time>
                <div className="dx-acts">
                  {busy === d.id ? (
                    <span className="icon-btn" aria-label="Working">
                      <Loader2 size={16} className="spin" />
                    </span>
                  ) : (
                    <>
                      <Link href={`/decks/${d.id}/views`} className="icon-btn" aria-label={`Who read ${d.title}`} title="Who read it">
                        <BookOpenCheck size={16} />
                      </Link>
                      {onDuplicate && (
                        <button type="button" className="icon-btn" onClick={() => onDuplicate(d)} aria-label={`Duplicate ${d.title}`} title="Duplicate">
                          <Copy size={16} />
                        </button>
                      )}
                      {onDelete && (
                        <button type="button" className="icon-btn" onClick={() => onDelete(d)} aria-label={`Delete ${d.title}`} title="Delete">
                          <Trash2 size={16} />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <Stage deck={now} read={reads && (reads.find((r) => r.deckId === now.id) ?? 'none')} mine={isMine(now)} />
    </div>
  );
}

/** The cover, large, with the deck's facts under it. A new cover fades in over the last one. */
function Stage({ deck: d, read, mine }: { deck: DeckSummary; read: ClientRead | 'none' | null; mine: boolean }) {
  const [layers, setLayers] = useState<DeckSummary[]>([d]);
  useEffect(() => {
    setLayers((ls) => {
      const top = ls[ls.length - 1];
      return top.id === d.id ? [...ls.slice(0, -1), d] : [...ls.filter((l) => l.id !== d.id).slice(-1), d];
    });
  }, [d]);
  return (
    <aside className="dx-stage" aria-label={`Cover of ${d.title}`}>
      <Link href={`/decks/${d.id}`} className="dx-cover" aria-label={`Open ${d.title}`} tabIndex={-1}>
        {layers.map((l, i) => (
          <div key={l.id} className={i ? 'dx-layer is-in' : 'dx-layer'} onAnimationEnd={(e) => e.target === e.currentTarget && setLayers((ls) => ls.slice(-1))}>
            <DeckCover deck={l} />
          </div>
        ))}
      </Link>
      <dl className="dx-facts">
        <div>
          <dt>Last change</dt>
          <dd>
            {mine ? 'You' : d.createdBy}
            {d.createdVia === 'mcp' && ' with Claude'}, {fmtDate(d.updatedAt)}
          </dd>
        </div>
        {!!d.slideCount && (
          <div>
            <dt>Length</dt>
            <dd>{d.slideCount} slides</dd>
          </div>
        )}
        {read && (
          <div>
            <dt>Client</dt>
            <dd>
              {read === 'none' ? (
                'No link sent yet'
              ) : read.lastAt ? (
                <Link href={`/decks/${d.id}/views`}>
                  Read for {readFor(read.ms)}
                  {read.longest && `, longest on ${read.longest}`}
                </Link>
              ) : (
                `Sent ${dayOf(read.sentAt)}, not opened yet`
              )}
            </dd>
          </div>
        )}
      </dl>
    </aside>
  );
}

/** The shape of the page while the list loads. */
export function DeckIndexSkeleton() {
  return (
    <div className="dx" aria-hidden>
      <div className="dx-list">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="dx-row skeleton">
            <i />
          </div>
        ))}
      </div>
      <div className="dx-stage">
        <div className="dx-cover skeleton" />
      </div>
    </div>
  );
}
