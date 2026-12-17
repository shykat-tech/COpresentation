'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { CaseSensitive, Replace, Search, WholeWord, X } from 'lucide-react';
import { findInDeck, replaceInDeck, type Deck, type FindOptions } from '@pm-deck/shared';
import { cls } from './elements';

/** Find & replace across every slide's texts (Ctrl+Shift+F). Floats under the top bar. */
export function FindReplace({
  deck,
  currentId,
  readOnly,
  onGoTo,
  onReplace,
  onClose,
}: {
  deck: Deck;
  currentId: string;
  readOnly: boolean;
  onGoTo: (slideId: string) => void;
  /** Applies the replacement to the latest deck (the caller saves the open slide's edits first). */
  onReplace: (apply: (d: Deck) => Deck) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [opts, setOpts] = useState<FindOptions>({});
  const [note, setNote] = useState<string | null>(null);

  const matches = useMemo(() => findInDeck(deck, query, opts), [deck, query, opts]);
  const total = matches.reduce((n, m) => n + m.count, 0);
  const slideNo = useMemo(() => new Map(deck.slides.map((s, i) => [s.id, { n: i + 1, label: s.label }])), [deck.slides]);

  const replace = (only?: Set<string>) => {
    const res = replaceInDeck(deck, query, replacement, opts, only);
    if (!res.count) return;
    onReplace((d) => replaceInDeck(d, query, replacement, opts, only).deck);
    setNote(`Replaced ${res.count} ${res.count === 1 ? 'match' : 'matches'}.`);
  };

  return (
    <div className="find-panel" role="dialog" aria-label="Find and replace">
      <div className="find-head">
        <strong>Find and replace</strong>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          <X size={16} />
        </button>
      </div>
      <div className="find-row">
        <label className="find-field">
          <Search size={15} />
          <input
            autoFocus
            value={query}
            placeholder="Find in every slide"
            onChange={(e) => {
              setQuery(e.target.value);
              setNote(null);
            }}
            onKeyDown={(e) => e.key === 'Escape' && onClose()}
          />
        </label>
        <button
          type="button"
          className={cls('tog', opts.matchCase && 'on')}
          onClick={() => setOpts((o) => ({ ...o, matchCase: !o.matchCase }))}
          title="Match case"
          aria-pressed={!!opts.matchCase}
        >
          <CaseSensitive size={16} />
        </button>
        <button
          type="button"
          className={cls('tog', opts.wholeWord && 'on')}
          onClick={() => setOpts((o) => ({ ...o, wholeWord: !o.wholeWord }))}
          title="Whole words only"
          aria-pressed={!!opts.wholeWord}
        >
          <WholeWord size={16} />
        </button>
      </div>
      {!readOnly && (
        <div className="find-row">
          <label className="find-field">
            <Replace size={15} />
            <input
              value={replacement}
              placeholder="Replace with"
              onChange={(e) => setReplacement(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && onClose()}
            />
          </label>
          <button type="button" className="tool-btn" disabled={!total} onClick={() => replace()}>
            Replace all
          </button>
        </div>
      )}
      <div className="find-meta">
        {note ??
          (query
            ? total
              ? `${total} ${total === 1 ? 'match' : 'matches'} on ${new Set(matches.map((m) => m.slideId)).size} ${
                  new Set(matches.map((m) => m.slideId)).size === 1 ? 'slide' : 'slides'
                }`
              : 'No matches'
            : 'Searches texts, buttons and shapes on every slide, shown or hidden.')}
      </div>
      {matches.length > 0 && (
        <ul className="find-list">
          {matches.map((m) => {
            const s = slideNo.get(m.slideId);
            return (
              <li key={`${m.slideId}:${m.path}`} className={cls(m.slideId === currentId && 'is-here')}>
                <button type="button" className="find-hit" onClick={() => onGoTo(m.slideId)}>
                  <span className="find-slide">
                    {s?.n} · {s?.label}
                  </span>
                  <span className="find-text">{highlight(m.text, query, opts)}</span>
                </button>
                {!readOnly && (
                  <button
                    type="button"
                    className="find-one"
                    onClick={() => replace(new Set([`${m.slideId}:${m.path}`]))}
                    title="Replace in this text"
                  >
                    Replace
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** The text around the first match, with every match marked. */
function highlight(text: string, query: string, opts: FindOptions): ReactNode {
  const flags = opts.matchCase ? 'g' : 'gi';
  const re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
  const first = text.search(re);
  const start = Math.max(0, first - 36);
  const clip = (start > 0 ? '…' : '') + text.slice(start, start + 140) + (text.length > start + 140 ? '…' : '');
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of clip.matchAll(re)) {
    parts.push(clip.slice(last, m.index));
    parts.push(<mark key={m.index}>{m[0]}</mark>);
    last = (m.index ?? 0) + m[0].length;
  }
  parts.push(clip.slice(last));
  return parts;
}
