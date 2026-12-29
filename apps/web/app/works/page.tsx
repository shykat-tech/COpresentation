'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Plus, Search } from 'lucide-react';
import type { WorkItem } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { useKept } from '@/lib/deleteLater';
import { LibraryHead } from '@/components/app/LibraryHead';
import { SideNav } from '@/components/app/SideNav';
import { useAuth } from '@/lib/auth';
import { useColorLight } from '@/lib/useRoomLight';
import { WorkEditor } from '@/components/works/WorkEditor';
import { WorkThumb } from '@/components/works/WorkThumb';

/** How wide each work hangs, in twelfths: rows of two uneven ones and of three, the last row always full. */
function spans(count: number): number[] {
  const rows = [[7, 5], [4, 4, 4], [5, 7]];
  const out: number[] = [];
  for (let r = 0; out.length < count; r++) {
    const left = count - out.length;
    const row = rows[r % rows.length];
    out.push(...(left === 1 ? [12] : left < row.length ? [5, 7] : row));
  }
  return out;
}

/** Past projects as a portfolio: large pictures in uneven sizes; pointing at one lights the page in its color. */
export default function WorksPage() {
  const canEdit = useAuth().can('pm');
  const [all, setWorks] = useState<WorkItem[] | null>(null);
  const works = useKept('work', all);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<WorkItem | 'new' | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  useColorLight(lit);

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

  const widths = spans(shown?.length ?? 0);

  return (
    <div className="app">
      <SideNav />
      <main className="page">
        <LibraryHead
          title="Works"
          about="Past projects, ready to drop into a deck as case studies."
          action={
            canEdit && (
              <button type="button" className="present-btn" onClick={() => setOpen('new')}>
                <Plus size={15} /> New work
              </button>
            )
          }
        />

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

        {works?.length === 0 && <p className="empty">No works yet. Add the first project with “New work”.</p>}
        {shown?.length === 0 && works?.length !== 0 && <p className="empty">Nothing matches “{q}”.</p>}
        <div className="folio" onPointerLeave={() => setLit(null)}>
          {works === null && !error && [7, 5].map((w) => <div key={w} className="folio-item skeleton" style={{ '--w': w } as CSSProperties} />)}
          {shown?.map((w, i) => {
            const pages = w.galleries.filter((g) => g.images.some(Boolean)).length;
            return (
              <button
                key={w.id}
                type="button"
                className={widths[i] === 4 ? 'folio-item is-third' : 'folio-item'}
                style={{ '--w': widths[i] } as CSSProperties}
                onClick={() => setOpen(w)}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setLit(w.color)}
                onFocus={() => setLit(w.color)}
              >
                <WorkThumb work={w} />
                <span className="folio-words">
                  <b>{w.name}</b>
                  <span>{[w.client, w.year].filter(Boolean).join(', ')}</span>
                  <small>{[w.services.join(', '), `${pages + 1} slide${pages ? 's' : ''}`].filter(Boolean).join(' · ')}</small>
                </span>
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
          onDeleted={() => setOpen(null)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
