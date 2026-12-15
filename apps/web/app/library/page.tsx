'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Search } from 'lucide-react';
import type { NewReferenceInput } from '@pm-deck/shared';
import { api, type ReferenceFilters } from '@/lib/api';
import { SideNav } from '@/components/app/SideNav';
import { useAuth } from '@/lib/auth';
import { AddReferenceForm, RefCardBody, RefThumb, TagLists } from '@/components/library/parts';
import { ReferenceDetail } from '@/components/library/ReferenceDetail';
import { useReferences } from '@/components/library/useReferences';

function Library() {
  const canEdit = useAuth().can('pm');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const openId = params.get('ref');
  const [filters, setFilters] = useState<ReferenceFilters>({});
  const { items, facets, error, replace, drop } = useReferences(filters);
  const set = (patch: ReferenceFilters) => setFilters((f) => ({ ...f, ...patch }));

  const open = useCallback(
    (id: string | null) => router.replace(id ? `${pathname}?ref=${id}` : pathname, { scroll: false }),
    [router, pathname],
  );

  // A link to one reference (e.g. from the activity feed) may point outside the current filter.
  const [extra, setExtra] = useState<typeof items>(null);
  const openItem = items?.find((i) => i.id === openId) ?? extra?.find((i) => i.id === openId) ?? null;
  useEffect(() => {
    if (!openId || !items || items.some((i) => i.id === openId)) return;
    api
      .getReference(openId)
      .then((i) => setExtra([i]))
      .catch(() => open(null));
  }, [openId, items, open]);

  const add = async (input: NewReferenceInput) => {
    replace(await api.addReference(input));
  };

  const filtered = Object.values(filters).some(Boolean);

  return (
    <div className="app">
      <SideNav />
      <main className="page">
        <header className="page-head">
          <div>
            <h1>Reference library</h1>
            <p>Paste a link and tag it. We screenshot the page and pick the section worth showing.</p>
          </div>
        </header>

        <TagLists facets={facets} />
        {canEdit && <AddReferenceForm onAdd={add} />}

        <div className="lib-filters" role="search">
          <label className="lib-search">
            <Search size={15} />
            <input
              type="search"
              placeholder="Search sites, sections, notes…"
              value={filters.q ?? ''}
              onChange={(e) => set({ q: e.target.value })}
              aria-label="Search references"
            />
          </label>
          <select
            className="field"
            value={filters.siteType ?? ''}
            onChange={(e) => set({ siteType: e.target.value })}
            aria-label="Site type"
          >
            <option value="">All site types</option>
            {(facets?.siteTypes ?? []).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <select
            className="field"
            value={filters.industry ?? ''}
            onChange={(e) => set({ industry: e.target.value })}
            aria-label="Industry"
          >
            <option value="">All industries</option>
            {(facets?.industries ?? []).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <select
            className="field"
            value={filters.section ?? ''}
            onChange={(e) => set({ section: e.target.value })}
            aria-label="Section"
          >
            <option value="">All sections</option>
            {(facets?.sections ?? []).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <select
            className="field"
            value={filters.service ?? ''}
            onChange={(e) => set({ service: e.target.value })}
            aria-label="Service"
          >
            <option value="">Tech &amp; design</option>
            <option value="tech">Tech</option>
            <option value="design">Design</option>
          </select>
          <select
            className="field"
            value={filters.minRating ?? ''}
            onChange={(e) => set({ minRating: Number(e.target.value) || undefined })}
            aria-label="Minimum rating"
          >
            <option value="">Any rating</option>
            {[5, 4, 3].map((n) => (
              <option key={n} value={n}>
                {n === 5 ? '★★★★★' : `${'★'.repeat(n)} and up`}
              </option>
            ))}
          </select>
          {filtered && (
            <button type="button" className="tool-btn" onClick={() => setFilters({})}>
              Clear
            </button>
          )}
        </div>

        {error && <p className="notice">{error}</p>}

        <div className="lib-grid">
          {items === null && !error && [0, 1, 2].map((i) => <div key={i} className="lib-card skeleton" />)}
          {items?.length === 0 && (
            <p className="empty">
              {filtered ? 'Nothing matches these filters.' : 'No references yet. Add the first link above.'}
            </p>
          )}
          {items?.map((item) => (
            <button key={item.id} type="button" className="lib-card" onClick={() => open(item.id)}>
              <RefThumb item={item} />
              <RefCardBody item={item} />
            </button>
          ))}
        </div>
      </main>

      {openItem && (
        <ReferenceDetail
          item={openItem}
          onChange={(i) => {
            replace(i);
            setExtra((x) => x?.map((e) => (e.id === i.id ? i : e)) ?? null);
          }}
          onDelete={(id) => {
            drop(id);
            open(null);
          }}
          onClose={() => open(null)}
        />
      )}
    </div>
  );
}

export default function LibraryPage() {
  return (
    <Suspense fallback={<div className="loading">Loading…</div>}>
      <Library />
    </Suspense>
  );
}
