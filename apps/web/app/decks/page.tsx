'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { DECK_STAGES, deckStage, type ClientRead, type DeckStage, type DeckSummary } from '@pm-deck/shared';
import { AppVersion } from '@/components/app/AppVersion';
import { DeckIndex, DeckIndexSkeleton } from '@/components/app/DeckIndex';
import { ImportDeck } from '@/components/app/ImportDeck';
import { SideNav } from '@/components/app/SideNav';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useDecks } from '@/lib/useDecks';

type Owner = 'all' | 'mine';
type Sort = 'edited' | 'title' | 'client';
const SORTS: { value: Sort; label: string }[] = [
  { value: 'edited', label: 'Last edited' },
  { value: 'title', label: 'Title A–Z' },
  { value: 'client', label: 'Client A–Z' },
];
/** Whose decks and their order are remembered in this browser. */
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

/** Every client deck, by where the pitch stands: an index of clients with the cover of the one pointed at. */
export default function DecksPage() {
  const { me, can } = useAuth();
  const { decks, offline, busy, error, reload, duplicate, remove, setStage } = useDecks();
  const canEdit = can('pm') && !offline;
  const [stage, setStageTab] = useState<DeckStage | 'all'>('all');
  const [owner, setOwner] = useState<Owner>('all');
  const [sort, setSort] = useState<Sort>('edited');
  const [query, setQuery] = useState('');
  /** What clients read, for the line under a cover. Null (not loaded): the line isn't shown. */
  const [reads, setReads] = useState<ClientRead[] | null>(null);
  useEffect(() => {
    api
      .clientReads()
      .then(setReads)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const v = readView();
    setOwner(v.owner);
    setSort(v.sort);
  }, []);
  const remember = (next: { owner?: Owner; sort?: Sort }) => {
    if (next.owner) setOwner(next.owner);
    if (next.sort) setSort(next.sort);
    try {
      window.localStorage.setItem(VIEW_KEY, JSON.stringify({ owner, sort, ...next }));
    } catch {
      /* private mode */
    }
  };

  const isMine = (d: DeckSummary) => !!d.createdById && d.createdById === me.id;
  const q = query.trim().toLowerCase();
  /** Whose and search first: the numbers on the stage tabs count these. */
  const found = useMemo(
    () =>
      (decks ?? []).filter(
        (d) =>
          (owner === 'all' || (d.createdById && d.createdById === me.id)) &&
          (!q || [d.title, d.client.name, d.client.industry, d.createdBy].some((t) => (t ?? '').toLowerCase().includes(q))),
      ),
    [decks, owner, q, me.id],
  );
  const shown = useMemo(() => {
    const by = (f: (d: DeckSummary) => string) => (a: DeckSummary, b: DeckSummary) => f(a).localeCompare(f(b), undefined, { sensitivity: 'base' });
    const list = found.filter((d) => stage === 'all' || deckStage(d) === stage);
    return list.sort(sort === 'title' ? by((d) => d.title) : sort === 'client' ? by((d) => d.client.name) : (a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [found, stage, sort]);

  return (
    <div className="app">
      <SideNav />
      <main className="page">
        <header className="page-head">
          <h1>Decks</h1>
          {canEdit && (
            <div className="page-head-acts">
              <ImportDeck onImported={reload} />
              <Link href="/decks/new" className="page-cta">
                <Plus size={17} /> New deck
              </Link>
            </div>
          )}
        </header>

        {offline && <p className="notice">Your decks can’t be reached right now, so this is the built-in sample deck. Reload the page in a moment.</p>}
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}

        {!offline && (
          <div className="deck-tools">
            <div className="tabs" role="group" aria-label="Where the pitch stands">
              {[{ value: 'all' as const, label: 'All' }, ...DECK_STAGES].map((s) => (
                <button key={s.value} type="button" className="tab" aria-pressed={stage === s.value} onClick={() => setStageTab(s.value)}>
                  {s.label} {decks && <em>{s.value === 'all' ? found.length : found.filter((d) => deckStage(d) === s.value).length}</em>}
                </button>
              ))}
            </div>
            <label className="lib-search deck-search">
              <Search size={16} />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search clients and work" aria-label="Search decks" />
              {query && (
                <button type="button" className="icon-btn" onClick={() => setQuery('')} aria-label="Clear search">
                  <X size={14} />
                </button>
              )}
            </label>
            <select className="field deck-whose" value={owner} onChange={(e) => remember({ owner: e.target.value as Owner })} aria-label="Whose decks">
              <option value="all">Everyone’s</option>
              <option value="mine">Mine</option>
            </select>
            <select className="field deck-sort" value={sort} onChange={(e) => remember({ sort: e.target.value as Sort })} aria-label="Sort decks">
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {decks === null ? (
          <DeckIndexSkeleton />
        ) : (
          <DeckIndex
            decks={shown}
            reads={reads}
            isMine={isMine}
            busy={busy}
            onDuplicate={canEdit ? (d) => void duplicate(d) : undefined}
            onDelete={canEdit ? (d) => void remove(d) : undefined}
            onStage={canEdit ? (d, s) => void setStage(d, s) : undefined}
          />
        )}

        {decks !== null && shown.length === 0 && (
          <div className="deck-empty">
            {decks.length === 0 ? (
              <p>No decks yet.{canEdit && ' Start one with “New deck”, or bring one in with “Import”.'}</p>
            ) : (
              <>
                <p>
                  No {owner === 'mine' ? 'decks of yours' : 'decks'}
                  {stage !== 'all' && ` marked ${DECK_STAGES.find((s) => s.value === stage)?.label}`}
                  {q && ` match “${query.trim()}”`}.
                </p>
                <button
                  type="button"
                  className="tool-btn"
                  onClick={() => {
                    setQuery('');
                    setStageTab('all');
                    remember({ owner: 'all' });
                  }}
                >
                  Show all decks
                </button>
              </>
            )}
          </div>
        )}
        <AppVersion />
      </main>
    </div>
  );
}
