'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { DECK_STAGES, deckStage, type Deck, type DeckStage, type DeckViews } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { nextStep } from '@/lib/nextStep';
import { clock, dayOf, readFor } from '@/lib/readTime';
import { SideNav } from './SideNav';

const STAGE_NOTE: Record<DeckStage, string> = {
  draft: 'Not with the client yet.',
  sent: 'Waiting for their answer.',
  won: 'Counted as won on the Decks page.',
  lost: 'Counted as lost on the Decks page.',
};

/** Who read a deck and what held them, from all its share links; where the pitch stands; what to do next. */
export function DeckViewsPage({ deckId }: { deckId: string }) {
  const canEdit = useAuth().can('pm');
  const [deck, setDeck] = useState<Deck | null>(null);
  const [views, setViews] = useState<DeckViews | null>(null);
  const [stage, setStage] = useState<DeckStage>('draft');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    Promise.all([api.getDeck(deckId), api.deckViews(deckId)])
      .then(([d, v]) => {
        setDeck(d);
        setStage(deckStage(d));
        setViews(v);
      })
      .catch((e) => setError((e as Error).message));
  }, [deckId]);

  const pick = async (next: DeckStage) => {
    const before = stage;
    setStage(next);
    setError(null);
    try {
      await api.setStage(deckId, next);
    } catch (e) {
      setStage(before);
      setError((e as Error).message);
    }
  };

  const top = views?.slides.reduce<DeckViews['slides'][number] | null>((a, s) => (!a || s.ms > a.ms ? s : a), null);
  const head = !views ? '' : !views.links ? 'Not shared yet' : !views.visits ? 'Nobody has opened it yet' : `They spent longest on ${top?.label ?? 'one slide'}`;
  const step = views && nextStep(views);

  return (
    <div className="app">
      <SideNav />
      <main className="page views">
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        {!views || !deck ? (
          !error && <div className="activity-skeleton" />
        ) : (
          <>
            <header className="page-head">
              <div>
                <p className="views-deck">{deck.title}</p>
                <h1>{head}</h1>
              </div>
              <Link href={`/decks/${deckId}`} className="page-cta is-quiet">
                Open the deck
              </Link>
            </header>
            <div className="views-cols">
              <section>
                <h2>Time on each slide</h2>
                {views.slides.length ? (
                  <>
                    <ul className="views-bars">
                      {views.slides.map((s) => (
                        <li key={s.slideId} className={s === top ? 'is-top' : undefined}>
                          <span title={s.label}>{s.label}</span>
                          <span className="views-bar" aria-hidden>
                            <i style={{ width: `${Math.max(1, (s.ms / (top?.ms || 1)) * 100)}%` }} />
                          </span>
                          <b>{clock(s.ms)}</b>
                        </li>
                      ))}
                    </ul>
                    <p className="views-sum">
                      Read for {readFor(views.totalMs)} in {views.visits} visit{views.visits === 1 ? '' : 's'}
                    </p>
                  </>
                ) : (
                  <p className="empty">
                    {views.links ? 'The slides they read, and for how long, show here once somebody opens the link.' : 'Open the deck and press Share to make a link for the client. What they read shows here.'}
                  </p>
                )}
              </section>
              <section>
                {views.readers.length > 0 && (
                  <>
                    <h2>Who read it</h2>
                    <ul className="reads">
                      {views.readers.map((r) => (
                        <li key={r.linkId}>
                          <span className="reads-top">
                            <b>{r.label}</b>
                            <b>{r.visits ? clock(r.ms) : ''}</b>
                          </span>
                          <span>
                            {r.visits
                              ? `${r.visits} visit${r.visits === 1 ? '' : 's'}, last ${r.lastAt ? dayOf(r.lastAt).toLowerCase() : ''}${r.longest ? `. Longest on ${r.longest}` : ''}`
                              : 'Not opened yet'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <h2>Where it stands</h2>
                <div className="tabs" role="group" aria-label="Where the pitch stands">
                  {DECK_STAGES.map((s) => (
                    <button key={s.value} type="button" className="tab" aria-pressed={stage === s.value} disabled={!canEdit} onClick={() => void pick(s.value)}>
                      {s.label}
                    </button>
                  ))}
                </div>
                <p className="views-note">{STAGE_NOTE[stage]}</p>
              </section>
            </div>
            {step && stage !== 'won' && stage !== 'lost' && (
              <section className="views-next">
                <div>
                  <h2>Suggested next step</h2>
                  <p>{message ? `“${step.message}”` : step.text}</p>
                </div>
                {message ? (
                  <button
                    type="button"
                    className="save-btn"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(step.message).catch(() => undefined);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                  >
                    {copied ? <Check size={17} /> : <Copy size={17} />} {copied ? 'Copied' : 'Copy the message'}
                  </button>
                ) : (
                  <button type="button" className="save-btn" onClick={() => setMessage(true)}>
                    Draft a message
                  </button>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
