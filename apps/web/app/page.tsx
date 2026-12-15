'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, Copy, Loader2, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { sampleDeck, type ActivityItem } from '@pm-deck/shared';
import { api, type DeckSummary } from '@/lib/api';
import { SideNav } from '@/components/app/SideNav';
import { useAuth } from '@/lib/auth';
import { ActivityLine, fmtDate } from '@/components/app/ActivityLine';

export default function Home() {
  const canEdit = useAuth().can('pm');
  const [decks, setDecks] = useState<DeckSummary[] | null>(null);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const router = useRouter();

  const duplicate = async (d: DeckSummary) => {
    setBusy(d.id);
    setActionError(null);
    try {
      const copy = await api.duplicateDeck(d.id);
      router.push(`/decks/${copy.id}`);
    } catch (err) {
      setActionError((err as Error).message);
      setBusy(null);
    }
  };
  const remove = async (d: DeckSummary) => {
    if (!window.confirm(`Delete “${d.title}”? This can’t be undone.`)) return;
    setBusy(d.id);
    setActionError(null);
    try {
      await api.deleteDeck(d.id);
      setDecks((list) => list?.filter((x) => x.id !== d.id) ?? null);
      api
        .activity(1)
        .then(setActivity)
        .catch(() => undefined);
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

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
      .activity(1)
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
          {canEdit && (
            <Link href="/decks/new" className="present-btn">
              <Plus size={15} /> New deck
            </Link>
          )}
        </header>

        {offline && (
          <p className="notice">
            The API isn’t reachable, so this is the built-in sample deck. Start it with <code>npm run dev:api</code>.
          </p>
        )}

        {actionError && <p className="notice">{actionError}</p>}

        {activity.length > 0 && (
          <section className="activity latest" aria-label="Latest change">
            {activity.map((a) => (
              <p key={a.id}>
                <ActivityLine a={a} />
                <time dateTime={a.createdAt}>{fmtDate(a.createdAt)}</time>
                <Link href="/activity" className="see-all">
                  All activity <ArrowRight size={13} />
                </Link>
              </p>
            ))}
          </section>
        )}

        <div className="deck-grid">
          {decks === null && <div className="deck-card skeleton" />}
          {(decks ?? []).map((d) => (
            <div key={d.id} className="deck-card-wrap">
              <Link href={`/decks/${d.id}`} className="deck-card">
                <div className="deck-thumb">
                  {d.client.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={d.client.logo} alt={`${d.client.name} logo`} className="deck-thumb-logo" />
                  ) : (
                    <span>{d.client.name}</span>
                  )}
                </div>
                <div className="deck-info">
                  <strong>{d.title}</strong>
                  <span>{d.client.industry}</span>
                  <span className="by">
                    {d.createdBy} · {d.createdVia === 'mcp' ? 'via Claude' : 'web'} · {fmtDate(d.updatedAt)}
                  </span>
                </div>
              </Link>
              {!offline && canEdit && (
                <div className="deck-actions">
                  {busy === d.id ? (
                    <span className="icon-btn" aria-label="Working">
                      <Loader2 size={15} className="spin" />
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => duplicate(d)}
                        aria-label={`Duplicate ${d.title}`}
                        title="Duplicate"
                      >
                        <Copy size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => remove(d)}
                        aria-label={`Delete ${d.title}`}
                        title="Delete"
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
