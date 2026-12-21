'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, StickyNote } from 'lucide-react';
import { cls } from '../elements';

/** Speaker notes for the open slide: a slim bar under the canvas that opens into a text box. */
export function SpeakerNotes({
  notes,
  open,
  onOpen,
  onChange,
  readOnly,
}: {
  notes: string;
  open: boolean;
  onOpen: (open: boolean) => void;
  onChange: (notes: string) => void;
  readOnly: boolean;
}) {
  const [text, setText] = useState(notes);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ text, onChange });
  latest.current = { text, onChange };
  // Typing commits after a pause; leaving the slide commits right away.
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        latest.current.onChange(latest.current.text);
      }
    },
    [],
  );
  const preview = notes.trim().split('\n')[0];
  return (
    <div className={cls('notes-bar', open && 'is-open')}>
      <button type="button" className="notes-toggle" onClick={() => onOpen(!open)} aria-expanded={open}>
        <StickyNote size={14} />
        <strong>Notes</strong>
        {!open && <span>{preview || (readOnly ? '' : 'Only you see them')}</span>}
        <ChevronLeft size={14} className="notes-chev" />
      </button>
      {open && (
        <textarea
          className="notes-input"
          value={text}
          readOnly={readOnly}
          autoFocus={!readOnly && !text}
          placeholder="What to say on this slide. Shown in presenter view, never to the client."
          onChange={(e) => {
            const v = e.target.value;
            setText(v);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => {
              timer.current = null;
              onChange(v);
            }, 400);
          }}
        />
      )}
    </div>
  );
}
