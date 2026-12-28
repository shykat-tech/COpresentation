'use client';

import { useMemo } from 'react';
import { Loader2, Replace } from 'lucide-react';
import { replaceDeck, visibleSlides, type Deck } from '@pm-deck/shared';
import { ImportDialog } from '@/components/app/ImportDialog';
import { Thumb } from '../Thumb';
import type { ReplaceState } from './useReplaceDeck';

/** Slides shown before the swap; the last place says how many more there are. */
const SHOWN = 9;
const slides = (n: number) => (n === 1 ? '1 slide' : `${n} slides`);

/** Top bar "⋯" → Replace the deck: pick the new design, look at it, then swap it in. */
export function ReplaceDialog({ deck, state }: { deck: Deck; state: ReplaceState }) {
  const incoming = state.job?.deck;
  return (
    <ImportDialog
      title="Replace the deck"
      intro="Upload a new design and it takes the place of every slide here. You see it before anything changes."
      meanwhile="You can close this and carry on editing. We’ll tell you here when the new deck is ready."
      again="Choose another file"
      uploading={state.uploading}
      job={state.job}
      error={state.error}
      onFile={(f) => void state.send(f)}
      onAgain={state.reset}
      onClose={state.close}
      ready={incoming && <NewDeck deck={deck} incoming={incoming} />}
      action={
        incoming && (
          <button type="button" className="save-btn" onClick={() => void state.apply()} disabled={state.busy} autoFocus>
            {state.busy ? <Loader2 size={14} className="spin" /> : <Replace size={14} />} Replace the deck
          </button>
        )
      }
    />
  );
}

function NewDeck({ deck, incoming }: { deck: Deck; incoming: Deck }) {
  const next = useMemo(() => replaceDeck(deck, incoming), [deck, incoming]);
  const shown = visibleSlides(next);
  const more = shown.length - SHOWN;
  return (
    <div className="replace-new">
      <p>
        <b>{slides(next.slides.length)}</b> will replace the {slides(deck.slides.length)} in this deck.
      </p>
      <div className="version-thumbs">
        {shown.slice(0, more > 0 ? SHOWN - 1 : SHOWN).map((s, i) => (
          <Thumb key={s.id} deck={next} slide={s} visible={shown} number={i + 1} width={150} />
        ))}
        {more > 0 && <span className="version-more">+{more + 1}</span>}
      </div>
      <ul className="import-tips">
        <li>The deck’s name, client, logo and brief stay. Its review status goes back to draft.</li>
        <li>Comments on the old slides stay in the comments list, marked “Removed slide”.</li>
        <li>Links you already shared will show the new deck.</li>
        <li>The deck as it is now is kept in Version history, so you can go back.</li>
      </ul>
    </div>
  );
}

/** The dialog is closed but its file isn't done with: where it is, and the way back. */
export function ReplaceNote({ state }: { state: ReplaceState }) {
  if (state.open || !(state.working || state.job || state.error)) return null;
  const text = state.working
    ? `Reading ${state.fileName}…`
    : state.job?.deck
      ? 'The new deck is ready. Look at it before it replaces this one.'
      : `${state.fileName} couldn’t be read.`;
  return (
    <div className="export-note" role="status">
      <span>{text}</span>
      <span className="replace-note-acts">
        <button type="button" className="tool-btn" onClick={() => state.setOpen(true)}>
          {state.working ? 'Show' : 'Take a look'}
        </button>
        {!state.working && (
          <button type="button" className="icon-btn" onClick={state.reset} aria-label="Dismiss">
            ×
          </button>
        )}
      </span>
    </div>
  );
}
