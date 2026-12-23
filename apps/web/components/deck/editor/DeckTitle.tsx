'use client';

import { useEffect, useRef, useState } from 'react';

/** The deck's name in the top bar: click to rename it in place (as in Figma). Enter or clicking away saves, Esc cancels. */
export function DeckTitle({
  title,
  hint,
  editable,
  onRename,
}: {
  title: string;
  /** Said in the tooltip under the name (who made the deck). */
  hint?: string;
  editable: boolean;
  onRename: (title: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);
  if (!editable) return <strong title={hint ? `${title}\n${hint}` : title}>{title}</strong>;
  const done = (save: boolean) => {
    setEditing(false);
    const next = draft.replace(/\s+/g, ' ').trim();
    if (save && next && next !== title) onRename(next);
  };
  return editing ? (
    <input
      ref={input}
      className="topbar-title-input"
      value={draft}
      maxLength={120}
      aria-label="Deck name"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => done(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          done(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          done(false);
        }
      }}
    />
  ) : (
    <button
      type="button"
      className="topbar-title-btn"
      title={`${title}\n${hint ? `${hint} · ` : ''}Click to rename`}
      onClick={() => {
        setDraft(title);
        setEditing(true);
      }}
    >
      <strong>{title}</strong>
    </button>
  );
}
