'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, LayoutTemplate, Paperclip } from 'lucide-react';
import type { ClientRead } from '@pm-deck/shared';
import { AppVersion } from '@/components/app/AppVersion';
import { DeckCard, DeckCardSkeleton } from '@/components/app/DeckCard';
import { ImportDeck } from '@/components/app/ImportDeck';
import { SideNav } from '@/components/app/SideNav';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dayOf, readFor } from '@/lib/readTime';
import { useDecks } from '@/lib/useDecks';

/** Home: start a pitch from the client's website, go on with the last deck, see what clients read. */
export default function Home() {
  const { me, can } = useAuth();
  const canEdit = can('pm');
  const router = useRouter();
  const { decks, offline, reload } = useDecks();
  const [reads, setReads] = useState<ClientRead[] | null>(null);
  const [readsError, setReadsError] = useState(false);
  const [site, setSite] = useState('');

  useEffect(() => {
    api
      .clientReads()
      .then(setReads)
      .catch(() => setReadsError(true));
  }, []);

  // The person's own last deck first (else the last one anybody changed), then the newest others.
  const last = decks?.find((d) => d.createdById && d.createdById === me.id) ?? decks?.[0];
  const recent = decks && last ? [last, ...decks.filter((d) => d !== last)].slice(0, 3) : decks;
  const isMine = (id?: string) => !!id && id === me.id;

  const start = (e: FormEvent) => {
    e.preventDefault();
    const url = site.trim();
    router.push(url ? `/decks/new?site=${encodeURIComponent(url)}` : '/decks/new');
  };

  return (
    <div className="app">
      <SideNav />
      <main className="page home">
        {canEdit ? (
          <section className="home-start">
            <h1>What are you pitching?</h1>
            <p className="home-lead">Start with the client’s website. You get a first draft in their colors.</p>
            <form className="home-ask" onSubmit={start}>
              <input
                type="text"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                value={site}
                onChange={(e) => setSite(e.target.value)}
                placeholder="Paste the client’s website"
                aria-label="Client’s website"
              />
              <button type="submit" className="save-btn">
                Make a first draft
              </button>
            </form>
            <div className="home-other">
              <Link href={site.trim() ? `/decks/new?brief&site=${encodeURIComponent(site.trim())}` : '/decks/new?brief'} className="page-cta is-quiet">
                <Paperclip size={17} /> Add the brief
              </Link>
              <Link href="/templates" className="page-cta is-quiet">
                <LayoutTemplate size={17} /> Start from a template
              </Link>
              {!offline && <ImportDeck onImported={reload} />}
            </div>
          </section>
        ) : (
          <h1>Hello, {me.name.split(' ')[0] || 'there'}</h1>
        )}

        {offline && <p className="notice">Your decks can’t be reached right now, so this is the built-in sample deck. Reload the page in a moment.</p>}

        <section>
          <div className="sec-head">
            <h2>Pick up where you left off</h2>
            {!!decks?.length && (
              <Link href="/decks" className="page-cta is-quiet">
                All decks <ArrowRight size={15} />
              </Link>
            )}
          </div>
          {recent?.length === 0 ? (
            <p className="empty">Your decks will be here. Start with a client’s website above, or import a design.</p>
          ) : (
            <div className="deck-grid">
              {recent ? recent.map((d) => <DeckCard key={d.id} deck={d} mine={isMine(d.createdById)} />) : [0, 1, 2].map((i) => <DeckCardSkeleton key={i} />)}
            </div>
          )}
        </section>

        <section>
          <h2>Clients are reading</h2>
          {readsError ? (
            <p className="empty">This list didn’t load. Reload the page in a moment.</p>
          ) : reads === null ? (
            <div className="activity-skeleton" />
          ) : reads.length ? (
            <ul className="home-reads">
              {reads
                .filter((r) => !decks || offline || decks.some((d) => d.id === r.deckId))
                .map((r) => (
                  <li key={r.deckId}>
                    <Link href={`/decks/${r.deckId}/views`}>
                      <b>{r.client || r.title}</b>
                      <span>{r.lastAt ? `Read for ${readFor(r.ms)}` : 'Not opened yet'}</span>
                      <span>{r.lastAt && r.longest ? `Longest on ${r.longest}` : ''}</span>
                      <time dateTime={r.lastAt ?? r.sentAt}>{r.lastAt ? dayOf(r.lastAt) : `Sent ${dayOf(r.sentAt)}`}</time>
                      <ArrowRight size={16} aria-hidden />
                    </Link>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="empty">Nothing sent yet. Share a deck with a link, and what the client reads shows here.</p>
          )}
        </section>
        <AppVersion />
      </main>
    </div>
  );
}
