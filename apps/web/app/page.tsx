'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Plus, Search, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { deckSummary, sampleDeck, type ActivityItem, type DeckSummary } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { deleteLater, useKept } from '@/lib/deleteLater';
import { SideNav } from '@/components/app/SideNav';
import { DeckCard } from '@/components/app/DeckCard';
import { ImportDeck } from '@/components/app/ImportDeck';
import { useAuth } from '@/lib/auth';
import { ActivityLine, fmtDate } from '@/components/app/ActivityLine';
import { confirmDialog } from '@/lib/dialog';

type Owner = 'all' | 'mine';
type Sort = 'edited' | 'title' | 'client';
const SORTS: { value: Sort; label: string }[] = [
  { value: 'edited', label: 'Last edited' },
  { value: 'title', label: 'Title A–Z' },
  { value: 'client', label: 'Client A–Z' },
];
/** The list view is remembered in this browser. */
const VIEW_KEY = 'pmdeck.home';

function readView(): { owner: Owner; sort: Sort } {
  try {
    const v = JSON.parse(window.localStorage.getItem(VIEW_KEY) ?? '{}');
    return {
      owner: v.owner === 'mine' ? 'mine' : 'all',
      sort: SORTS.some((s) => s.value === v.sort) ? v.sort : 'edited',
    };
  } catch {
    return { owner: 'all', sort: 'edited' };
  }
}

export default function Home() {
  const { me, can } = useAuth();
  const canEdit = can('pm');
  const [allDecks, setDecks] = useState<DeckSummary[] | null>(null);
  const decks = useKept('deck', allDecks);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [owner, setOwner] = useState<Owner>('all');
  const [sort, setSort] = useState<Sort>('edited');
  const [query, setQuery] = useState('');
  const router = useRouter();

  useEffect(() => {
    const v = readView();
    setOwner(v.owner);
    setSort(v.sort);
  }, []);
  const remember = (next: { owner?: Owner; sort?: Sort }) => {
    const v = { owner, sort, ...next };
    if (next.owner) setOwner(next.owner);
    if (next.sort) setSort(next.sort);
    try {
      window.localStorage.setItem(VIEW_KEY, JSON.stringify(v));
    } catch {
      /* private mode */
    }
  };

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
    if (!(await confirmDialog({ title: `Delete “${d.title}”?`, message: 'The deck goes with its history, comments and share links. You get 10 seconds to undo.', confirmLabel: 'Delete deck' }))) return;
    deleteLater({
      kind: 'deck',
      id: d.id,
      path: `/decks/${d.id}`,
      text: `Deleted “${d.title}”`,
      onDone: () =>
        void api
          .activity(1)
          .then(setActivity)
          .catch(() => undefined),
    });
  };

  useEffect(() => {
    api
      .listDecks()
      .then(setDecks)
      .catch(() => {
        setOffline(true);
        setDecks([deckSummary(sampleDeck)]);
      });
    api
      .activity(1)
      .then(setActivity)
      .catch(() => setActivity([]));
  }, []);

  /** An import finished while the list was open. */
  const reload = useCallback(() => {
    api.listDecks().then(setDecks).catch(() => undefined);
    api.activity(1).then(setActivity).catch(() => undefined);
  }, []);

  const isMine = (d: DeckSummary) => !!d.createdById && d.createdById === me.id;
  const mineCount = (decks ?? []).filter(isMine).length;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (decks ?? []).filter(
      (d) =>
        (owner === 'all' || (d.createdById && d.createdById === me.id)) &&
        (!q ||
          [d.title, d.client.name, d.client.industry, d.createdBy].some((t) => (t ?? '').toLowerCase().includes(q))),
    );
    const by = (f: (d: DeckSummary) => string) => (a: DeckSummary, b: DeckSummary) =>
      f(a).localeCompare(f(b), undefined, { sensitivity: 'base' });
    if (sort === 'title') list.sort(by((d) => d.title));
    else if (sort === 'client') list.sort(by((d) => d.client.name));
    else list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return list;
  }, [decks, owner, query, sort, me.id]);

  const filtering = owner === 'mine' || query.trim() !== '';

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
            <div className="page-head-acts">
              {!offline && <ImportDeck onImported={reload} />}
              <Link href="/decks/new" className="primary-btn page-cta">
                <Plus size={15} /> New deck
              </Link>
            </div>
          )}
        </header>

        {offline && (
          <p className="notice">
            Your decks can’t be reached right now, so this is the built-in sample deck. Reload the page in a moment.
          </p>
        )}

        {actionError && <p className="notice">{actionError}</p>}

        {activity.length > 0 && (
          <section className="activity latest" aria-label="Latest change">
            {activity.map((a) => (
              <p key={a.id}>
                <span className="latest-line">
                  <ActivityLine a={a} />
                </span>
                <time dateTime={a.createdAt}>{fmtDate(a.createdAt)}</time>
                <Link href="/activity" className="see-all">
                  All activity <ArrowRight size={13} />
                </Link>
              </p>
            ))}
          </section>
        )}

        {!offline && (
          <div className="deck-tools">
            <div
              className="seg deck-owner"
              role="group"
              aria-label="Whose decks"
              style={{ '--cols': 2 } as React.CSSProperties}
            >
              <button
                type="button"
                className={owner === 'all' ? 'on' : undefined}
                aria-pressed={owner === 'all'}
                onClick={() => remember({ owner: 'all' })}
              >
                All decks <em>{decks?.length ?? ''}</em>
              </button>
              <button
                type="button"
                className={owner === 'mine' ? 'on' : undefined}
                aria-pressed={owner === 'mine'}
                onClick={() => remember({ owner: 'mine' })}
              >
                Mine <em>{decks ? mineCount : ''}</em>
              </button>
            </div>
            <label className="lib-search deck-search">
              <Search size={15} />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, client or industry"
                aria-label="Search decks"
              />
              {query && (
                <button type="button" className="icon-btn" onClick={() => setQuery('')} aria-label="Clear search">
                  <X size={14} />
                </button>
              )}
            </label>
            <select
              className="field deck-sort"
              value={sort}
              onChange={(e) => remember({ sort: e.target.value as Sort })}
              aria-label="Sort decks"
            >
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="deck-grid">
          {decks === null && (
            <>
              {[0, 1, 2].map((i) => (
                <div key={i} className="deck-card skeleton" aria-hidden>
                  <div className="deck-thumb" />
                  <div className="deck-info">
                    <i />
                    <i />
                  </div>
                </div>
              ))}
            </>
          )}
          {shown.map((d) => (
            <DeckCard
              key={d.id}
              deck={d}
              mine={isMine(d)}
              busy={busy === d.id}
              onDuplicate={!offline && canEdit ? () => duplicate(d) : undefined}
              onDelete={!offline && canEdit ? () => remove(d) : undefined}
            />
          ))}
        </div>

        {decks !== null && shown.length === 0 && (
          <div className="deck-empty">
            {query.trim() ? (
              <>
                <p>
                  No {owner === 'mine' ? 'decks of yours' : 'decks'} match “{query.trim()}”.
                </p>
                <button type="button" className="tool-btn" onClick={() => setQuery('')}>
                  Clear search
                </button>
              </>
            ) : owner === 'mine' ? (
              <>
                <p>You haven’t made a deck yet.</p>
                {canEdit ? (
                  <Link href="/decks/new" className="present-btn">
                    <Plus size={15} /> New deck
                  </Link>
                ) : (
                  <button type="button" className="tool-btn" onClick={() => remember({ owner: 'all' })}>
                    Show all decks
                  </button>
                )}
              </>
            ) : (
              <p>No decks yet.{canEdit && ' Start one with “New deck”, or bring one in with “Import”.'}</p>
            )}
          </div>
        )}
        {filtering && shown.length > 0 && decks && shown.length < decks.length && (
          <p className="deck-count">
            Showing {shown.length} of {decks.length} decks
          </p>
        )}
        <AppVersion />
      </main>
    </div>
  );
}

/** The version running (root package.json) and the build (the commit GitLab built; "dev" locally). */
function AppVersion() {
  const version = process.env.NEXT_PUBLIC_APP_VERSION;
  const build = process.env.NEXT_PUBLIC_APP_BUILD;
  if (!version) return null;
  return (
    <p className={build === 'dev' ? 'app-version is-dev' : 'app-version'} title={`COpresentation ${version}, build ${build}`}>
      v{version}
      {build && <span> · {build}</span>}
    </p>
  );
}
