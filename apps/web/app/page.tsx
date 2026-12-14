'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Bot, Library, Plus, Settings, Sparkles } from 'lucide-react';
import { sampleDeck } from '@pm-deck/shared';
import { api, type DeckSummary } from '@/lib/api';

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function Home() {
  const [decks, setDecks] = useState<DeckSummary[] | null>(null);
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
  }, []);

  return (
    <div className="app">
      <aside className="sidenav">
        <div className="brand">
          <span className="wordmark">
            <b>CO</b>design
          </span>
          <small>PM Deck</small>
        </div>
        <nav>
          <Link href="/" className="on">
            <Sparkles size={16} /> Decks
          </Link>
          <span className="soon" title="Milestone 2">
            <Library size={16} /> Reference library <em>soon</em>
          </span>
          <Link href="/settings">
            <Settings size={16} /> Settings
          </Link>
        </nav>
      </aside>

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

        <section className="activity">
          {(decks ?? []).map((d) => (
            <p key={`a-${d.id}`}>
              <Bot size={15} /> <strong>{d.createdBy}</strong>{' '}
              {d.createdVia === 'mcp' ? 'generated a deck via Claude for' : 'created a deck for'}{' '}
              <strong>{d.client.name}</strong>
              <time>{fmtDate(d.updatedAt)}</time>
            </p>
          ))}
        </section>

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
