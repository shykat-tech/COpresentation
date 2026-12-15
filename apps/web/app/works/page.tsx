'use client';

import { useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { WorkItem } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { SideNav } from '@/components/app/SideNav';
import { useAuth } from '@/lib/auth';
import { WorkEditor } from '@/components/works/WorkEditor';
import { WorkThumb } from '@/components/works/WorkThumb';

export default function WorksPage() {
  const canEdit = useAuth().can('pm');
  const [works, setWorks] = useState<WorkItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<WorkItem | 'new' | null>(null);

  useEffect(() => {
    api
      .listWorks()
      .then(setWorks)
      .catch((err) => setError((err as Error).message));
  }, []);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!works || !term) return works;
    return works.filter((w) =>
      [w.name, w.client, w.industry, w.year, ...w.services].some((s) => s.toLowerCase().includes(term)),
    );
  }, [works, q]);

  return (
    <div className="app">
      <SideNav />
      <main className="page">
        <header className="page-head">
          <div>
            <h1>Works</h1>
            <p>Our past projects. Add one here once, then switch it on in any deck under Deck → Case studies.</p>
          </div>
          {canEdit && (
            <button type="button" className="present-btn" onClick={() => setOpen('new')}>
              <Plus size={15} /> New work
            </button>
          )}
        </header>

        {(works?.length ?? 0) > 6 && (
          <div className="lib-filters" role="search">
            <label className="lib-search">
              <Search size={15} />
              <input
                type="search"
                placeholder="Search projects, clients, services…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label="Search works"
              />
            </label>
          </div>
        )}

        {error && <p className="notice">{error}</p>}

        <div className="lib-grid work-grid">
          {works === null && !error && [0, 1, 2].map((i) => <div key={i} className="lib-card skeleton" />)}
          {works?.length === 0 && <p className="empty">No works yet. Add the first project with “New work”.</p>}
          {shown?.length === 0 && works?.length !== 0 && <p className="empty">Nothing matches “{q}”.</p>}
          {shown?.map((w) => {
            const pages = w.galleries.filter((g) => g.images.some(Boolean)).length;
            return (
              <button key={w.id} type="button" className="lib-card work-card" onClick={() => setOpen(w)}>
                <WorkThumb work={w} />
                <div className="work-card-body">
                  <strong>{w.name}</strong>
                  <span>{[w.client, w.industry, w.year].filter(Boolean).join(' · ')}</span>
                  <small>
                    {pages + 1} slide{pages ? 's' : ''}
                    {w.services.length ? ` · ${w.services.join(', ')}` : ''}
                  </small>
                </div>
              </button>
            );
          })}
        </div>
      </main>

      {open && (
        <WorkEditor
          key={open === 'new' ? 'new' : open.id}
          work={open === 'new' ? null : open}
          onSaved={(w) => {
            setWorks((list) => [w, ...(list ?? []).filter((x) => x.id !== w.id)]);
            setOpen(null);
          }}
          onDeleted={(id) => {
            setWorks((list) => list?.filter((x) => x.id !== id) ?? null);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
