'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search, X } from 'lucide-react';
import type { RefTier, ReferenceItem, ServiceLine } from '@pm-deck/shared';
import type { ReferenceFilters } from '@/lib/api';
import { RefCardBody, RefThumb } from './parts';
import { useReferences } from './useReferences';

const TIER_LABEL: Record<RefTier, string> = {
  primary: 'Primary (on the slide)',
  secondary: 'Secondary (in “More references”)',
  tertiary: 'Tertiary (in “More references”)',
};

interface Props {
  industry: string;
  service?: ServiceLine;
  /** Library ids already on this slide. */
  used: string[];
  defaultTier: RefTier;
  onPick: (item: ReferenceItem, tier: RefTier) => void;
  onClose: () => void;
}

/** Choose references from the library for a references slide, filtered to the client's industry. */
export function ReferencePicker({ industry, service, used, defaultTier, onPick, onClose }: Props) {
  const [filters, setFilters] = useState<ReferenceFilters>({ industry: industry || undefined, service });
  const [tier, setTier] = useState<RefTier>(defaultTier);
  const { items, facets, error } = useReferences(filters);
  const searchRef = useRef<HTMLInputElement>(null);
  const set = (patch: ReferenceFilters) => setFilters((f) => ({ ...f, ...patch }));

  useEffect(() => {
    searchRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Keep the industry option visible even before the library has an item tagged with it.
  const industries = [...new Set([...(industry ? [industry] : []), ...(facets?.industries ?? [])])];
  const ready = items?.filter((i) => i.shotStatus === 'ready' && i.sectionUrl) ?? null;

  return createPortal(
    <div
      className="lib-detail-wrap picker-wrap"
      onMouseDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="picker" role="dialog" aria-modal="true" aria-label="Add references from the library">
        <header className="lib-detail-head">
          <div>
            <h2>Add from library</h2>
            <p>Click a reference to add it to this slide.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="lib-filters">
          <label className="lib-search">
            <Search size={15} />
            <input
              ref={searchRef}
              type="search"
              placeholder="Search…"
              value={filters.q ?? ''}
              onChange={(e) => set({ q: e.target.value })}
              aria-label="Search references"
            />
          </label>
          <select className="field" value={filters.industry ?? ''} onChange={(e) => set({ industry: e.target.value || undefined })} aria-label="Industry">
            <option value="">All industries</option>
            {industries.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <select className="field" value={filters.siteType ?? ''} onChange={(e) => set({ siteType: e.target.value || undefined })} aria-label="Site type">
            <option value="">All site types</option>
            {(facets?.siteTypes ?? []).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <select className="field" value={filters.service ?? ''} onChange={(e) => set({ service: e.target.value || undefined })} aria-label="Service">
            <option value="">Tech &amp; creative</option>
            <option value="tech">Tech</option>
            <option value="design">Creative</option>
          </select>
          <label className="picker-tier">
            Add as
            <select className="field" value={tier} onChange={(e) => setTier(e.target.value as RefTier)}>
              {(Object.keys(TIER_LABEL) as RefTier[]).map((t) => (
                <option key={t} value={t}>
                  {TIER_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {error && <p className="notice">{error}</p>}

        <div className="lib-grid picker-grid">
          {ready === null && !error && [0, 1, 2].map((i) => <div key={i} className="lib-card skeleton" />)}
          {ready?.length === 0 && (
            <p className="empty">
              Nothing in the library matches{filters.industry ? ` “${filters.industry}”` : ''}.{' '}
              {filters.industry && (
                <button type="button" className="link-btn" onClick={() => set({ industry: undefined })}>
                  Show all industries
                </button>
              )}
            </p>
          )}
          {ready?.map((item) => {
            const isUsed = used.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                className={isUsed ? 'lib-card is-used' : 'lib-card'}
                disabled={isUsed}
                onClick={() => onPick(item, tier)}
              >
                <RefThumb item={item} />
                <RefCardBody item={item} />
                {isUsed && (
                  <span className="used-badge">
                    <Check size={13} /> On this slide
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
