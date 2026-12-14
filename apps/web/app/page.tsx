'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Bot, FilePen, FilePlus2, Import, Library, Plus } from 'lucide-react';
import { sampleDeck, type ActivityItem } from '@pm-deck/shared';
import { api, type DeckSummary } from '@/lib/api';
import { SideNav } from '@/components/app/SideNav';

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function ActivityLine({ a }: { a: ActivityItem }) {
  const deckLink = (
    <Link href={`/decks/${a.targetId}`}>
      <strong>{a.meta.client || a.meta.title || a.targetId}</strong>
    </Link>
  );
  switch (a.verb) {
    case 'deck.created':
      return a.meta.via === 'mcp' ? (
        <>
          <Bot size={15} /> <strong>{a.actor}</strong> generated a deck for {deckLink} via Claude
        </>
      ) : (
        <>
          <FilePlus2 size={15} /> <strong>{a.actor}</strong> created a deck for {deckLink}
        </>
      );
    case 'deck.updated':
      return (
        <>
          <FilePen size={15} /> <strong>{a.actor}</strong> edited the deck for {deckLink}
        </>
      );
    case 'deck.imported':
      return (
        <>
          <Import size={15} /> The deck for {deckLink} moved to the database
        </>
      );
    case 'reference.added':
      return (
        <>
          <Library size={15} /> <strong>{a.actor}</strong> added{' '}
          <Link href={`/library?ref=${a.targetId}`}>
            <strong>{a.meta.siteName || 'a reference'}</strong>
          </Link>{' '}
          to the reference library
        </>
      );
    default:
      return null;
  }
}

export default function Home() {
  const [decks, setDecks] = useState<DeckSummary[] | null>(null);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    api
      .listDecks()
      .then(setDecks)
      .catch(() => {
        setOffline(true);
        const { id, title, client, createdBy, createdVia, updatedAt } = sampleDeck;
        setDecks([{ id, title, client, createdBy, createdVia, updatedAt }]);
      });
    api
      .activity(8)
      .then(setActivity)
      .catch(() => setActivity([]));
  }, []);

  return (
    <div className="app">
      <SideNav />

      <main className="page">
        <header className="page-head">
          <div>
            <h1>Decks</h1>
            <p>Every deck made here or from a PM’s Claude shows up in this list.</p>
          </div>
          <button type="button" className="present-btn" disabled title="Deck builder lands in the next milestone">
            <Plus size={15} /> New deck
          </button>
        </header>

        {offline && (
          <p className="notice">
            The API isn’t reachable, so this is the built-in sample deck. Start it with <code>npm run dev:api</code>.
          </p>
        )}

        {activity.length > 0 && (
          <section className="activity" aria-label="Recent activity">
            {activity.map((a) => (
              <p key={a.id}>
                <ActivityLine a={a} />
                <time dateTime={a.createdAt}>{fmtDate(a.createdAt)}</time>
              </p>
            ))}
          </section>
        )}

        <div className="deck-grid">
          {decks === null && <div className="deck-card skeleton" />}
          {(decks ?? []).map((d) => (
            <Link key={d.id} href={`/decks/${d.id}`} className="deck-card">
              <div className="deck-thumb">
                <span>{d.client.name}</span>
              </div>
              <div className="deck-info">
                <strong>{d.title}</strong>
                <span>{d.client.industry}</span>
                <span className="by">
                  {d.createdBy} · {d.createdVia === 'mcp' ? 'via Claude' : 'web'} · {fmtDate(d.updatedAt)}
                </span>
              </div>
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
