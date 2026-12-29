'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Plus } from 'lucide-react';
import type { NewReferenceInput } from '@pm-deck/shared';
import { api, type ReferenceFilters } from '@/lib/api';
import { LibraryHead } from '@/components/app/LibraryHead';
import { SideNav } from '@/components/app/SideNav';
import { useAuth } from '@/lib/auth';
import { NewReferenceDialog } from '@/components/library/NewReferenceDialog';
import { RefCardBody, RefThumb } from '@/components/library/parts';
import { RefFilters } from '@/components/library/RefFilters';
import { ReferenceDetail } from '@/components/library/ReferenceDetail';
import { useReferences } from '@/components/library/useReferences';

function Library() {
  const canEdit = useAuth().can('pm');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const openId = params.get('ref');
  const [filters, setFilters] = useState<ReferenceFilters>({});
  const { items, facets, error, replace } = useReferences(filters);
  const [adding, setAdding] = useState(false);
  const closeNew = useCallback(() => setAdding(false), []);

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
        <LibraryHead
          title="References"
          about="Sites worth showing a client, with the section that makes the point."
          action={
            canEdit && (
              <button type="button" className="present-btn page-cta" onClick={() => setAdding(true)}>
                <Plus size={16} /> New reference
              </button>
            )
          }
        />

        <RefFilters filters={filters} facets={facets} onChange={setFilters} />

        {error && <p className="notice">{error}</p>}

        <div className="lib-grid">
          {items === null && !error && [0, 1, 2].map((i) => <div key={i} className="lib-card skeleton" />)}
          {items?.length === 0 && (
            <p className="empty">
              {filtered ? 'Nothing matches these filters.' : 'No references yet. Add the first link with “New reference”.'}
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

      {adding && <NewReferenceDialog onAdd={add} onClose={closeNew} />}
      {openItem && (
        <ReferenceDetail
          item={openItem}
          onChange={(i) => {
            replace(i);
            setExtra((x) => x?.map((e) => (e.id === i.id ? i : e)) ?? null);
          }}
          onDelete={() => open(null)}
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
