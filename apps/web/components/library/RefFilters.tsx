'use client';

import { useEffect, useRef, useState } from 'react';
import { ListFilter, Search, X } from 'lucide-react';
import type { ReferenceFacets, ReferenceFilters } from '@/lib/api';
import { SERVICE_LABEL } from './parts';

const stars = (n: number) => (n === 5 ? '★★★★★' : `${'★'.repeat(n)} and up`);

/** The library's toolbar: search, one Filter button that opens every filter, and a chip for each one that is on. */
export function RefFilters({
  filters,
  facets,
  onChange,
}: {
  filters: ReferenceFilters;
  facets: ReferenceFacets | null;
  onChange: (f: ReferenceFilters) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const set = (patch: ReferenceFilters) => onChange({ ...filters, ...patch });

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const list = (values: string[] | undefined) => (values ?? []).map((v) => ({ value: v, label: v }));
  const rows = [
    { key: 'siteType', label: 'Site type', all: 'All site types', options: list(facets?.siteTypes) },
    { key: 'industry', label: 'Industry', all: 'All industries', options: list(facets?.industries) },
    { key: 'section', label: 'Section', all: 'All sections', options: list(facets?.sections) },
    { key: 'service', label: 'Service', all: 'Tech & creative', options: Object.entries(SERVICE_LABEL).map(([value, label]) => ({ value, label })) },
    { key: 'minRating', label: 'Rating', all: 'Any rating', options: [5, 4, 3].map((n) => ({ value: String(n), label: stars(n) })) },
  ] as const;
  const pick = (key: (typeof rows)[number]['key'], v: string) => set({ [key]: key === 'minRating' ? Number(v) || undefined : v || undefined });
  const on = rows.filter((r) => filters[r.key]);
  const clear = () => onChange({ q: filters.q });

  return (
    <>
      <div className="lib-filters ref-tools" role="search">
        <label className="lib-search">
          <Search size={15} />
          <input type="search" placeholder="Search sites, sections, notes…" value={filters.q ?? ''} onChange={(e) => set({ q: e.target.value })} aria-label="Search references" />
        </label>
        <div className="ref-filter" ref={box}>
          <button ref={button} type="button" className="tool-btn" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
            <ListFilter size={15} /> Filter
          </button>
          {open && (
            <div className="ref-filter-pop" role="dialog" aria-label="Filters">
              {rows.map((r) => (
                <label key={r.key}>
                  {r.label}
                  <select className="field" value={String(filters[r.key] ?? '')} onChange={(e) => pick(r.key, e.target.value)}>
                    <option value="">{r.all}</option>
                    {r.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
      {on.length > 0 && (
        <div className="ref-chips">
          {on.map((r) => {
            const value = String(filters[r.key]);
            const label = r.options.find((o) => o.value === value)?.label ?? value;
            return (
              <button key={r.key} type="button" className="ref-chip" onClick={() => pick(r.key, '')} aria-label={`Remove filter: ${label}`}>
                {label} <X size={13} />
              </button>
            );
          })}
          <button type="button" className="link-btn" onClick={clear}>
            Clear
          </button>
        </div>
      )}
    </>
  );
}
