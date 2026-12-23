'use client';

import { FormEvent, useState } from 'react';
import { CircleAlert, ExternalLink, Loader2, Plus, Star } from 'lucide-react';
import type { NewReferenceInput, ReferenceItem, ServiceLine } from '@pm-deck/shared';
import type { ReferenceFacets } from '@/lib/api';

export const SERVICE_LABEL: Record<ServiceLine, string> = { tech: 'Tech', design: 'Creative' };

/** Suggested tags before the library has its own values. */
export const STARTER = {
  siteTypes: ['Corporate', 'E-commerce', 'Real estate', 'Portfolio', 'SaaS', 'Brand identity', 'Hospitality', 'Education', 'Healthcare', 'NGO'],
  sections: ['Hero', 'About', 'Services', 'Product listing', 'Product detail', 'Case studies', 'Team', 'Careers', 'Contact', 'Footer', 'Navigation', 'Checkout'],
  industries: ['Conglomerate', 'Real estate', 'Manufacturing', 'Fashion & retail', 'FMCG', 'Banking & finance', 'Telecom', 'Hospitality', 'Healthcare', 'Education', 'Tech', 'Development / NGO'],
};

export const merged = (own: string[] | undefined, starter: string[]) =>
  [...new Map([...(own ?? []), ...starter].map((v) => [v.toLowerCase(), v])).values()];

export function TagLists({ facets }: { facets: ReferenceFacets | null }) {
  return (
    <>
      <datalist id="ref-site-types">
        {merged(facets?.siteTypes, STARTER.siteTypes).map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <datalist id="ref-sections">
        {merged(facets?.sections, STARTER.sections).map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <datalist id="ref-industries">
        {merged(facets?.industries, STARTER.industries).map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
    </>
  );
}

export function Stars({
  value,
  onChange,
  size = 14,
}: {
  value?: number;
  onChange?: (v: number | undefined) => void;
  size?: number;
}) {
  if (!onChange) {
    if (!value) return null;
    return (
      <span className="stars" aria-label={`Rated ${value} of 5`}>
        {Array.from({ length: value }, (_, i) => (
          <Star key={i} size={size} fill="currentColor" />
        ))}
      </span>
    );
  }
  return (
    <span className="stars is-input" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n > 1 ? 's' : ''}`}
          className={value && n <= value ? 'on' : undefined}
          onClick={() => onChange(value === n ? undefined : n)}
        >
          <Star size={size} fill={value && n <= value ? 'currentColor' : 'none'} />
        </button>
      ))}
    </span>
  );
}

export function RefThumb({ item }: { item: ReferenceItem }) {
  if (item.shotStatus === 'pending') {
    return (
      <div className="ref-thumb is-pending">
        <Loader2 size={18} className="spin" />
        <span>Taking screenshot…</span>
      </div>
    );
  }
  if (item.shotStatus === 'failed' || !item.sectionUrl) {
    return (
      <div className="ref-thumb is-failed" title={item.shotError}>
        <CircleAlert size={18} />
        <span>Screenshot failed</span>
      </div>
    );
  }
  return (
    <div className="ref-thumb">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={item.sectionUrl} alt={`${item.siteName}: ${item.section}`} loading="lazy" />
    </div>
  );
}

export function RefCardBody({ item }: { item: ReferenceItem }) {
  return (
    <div className="lib-card-body">
      <div className="lib-card-top">
        <strong>{item.siteName}</strong>
        <Stars value={item.rating} size={12} />
      </div>
      <span className="lib-card-section">{item.section || '—'}</span>
      <div className="tags">
        {item.siteType && <span className="tag">{item.siteType}</span>}
        {item.industry && <span className="tag">{item.industry}</span>}
        <span className={`tag svc-${item.service}`}>{SERVICE_LABEL[item.service]}</span>
      </div>
      <span className="lib-card-by">
        Added by {item.addedBy || '—'}
        <a href={item.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} aria-label="Open live site">
          <ExternalLink size={12} />
        </a>
      </span>
    </div>
  );
}

const EMPTY: NewReferenceInput = { url: '', siteName: '', siteType: '', section: '', industry: '', service: 'tech' };

export function AddReferenceForm({
  onAdd,
  defaults,
}: {
  onAdd: (input: NewReferenceInput) => Promise<void>;
  defaults?: Partial<NewReferenceInput>;
}) {
  const [form, setForm] = useState<NewReferenceInput>({ ...EMPTY, ...defaults });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<NewReferenceInput>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    let url = form.url.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    setBusy(true);
    setError(null);
    try {
      await onAdd({ ...form, url });
      setForm({ ...EMPTY, ...defaults });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="lib-add" onSubmit={submit}>
      <div className="lib-add-row">
        <label className="grow">
          Link
          <input
            className="field"
            type="text"
            inputMode="url"
            placeholder="https://example.com/about"
            value={form.url}
            onChange={(e) => set({ url: e.target.value })}
            required
          />
        </label>
        <label>
          Site name <em>optional</em>
          <input
            className="field"
            placeholder="From the page title"
            value={form.siteName}
            onChange={(e) => set({ siteName: e.target.value })}
          />
        </label>
      </div>
      <div className="lib-add-row">
        <label>
          Site type
          <input className="field" list="ref-site-types" placeholder="Corporate" value={form.siteType} onChange={(e) => set({ siteType: e.target.value })} />
        </label>
        <label>
          Section <em>optional</em>
          <input
            className="field"
            list="ref-sections"
            placeholder="AI picks one"
            value={form.section}
            onChange={(e) => set({ section: e.target.value })}
          />
        </label>
        <label>
          Industry
          <input className="field" list="ref-industries" placeholder="Real estate" value={form.industry} onChange={(e) => set({ industry: e.target.value })} />
        </label>
        <label>
          Service
          <select className="field" value={form.service} onChange={(e) => set({ service: e.target.value as ServiceLine })}>
            <option value="tech">Tech</option>
            <option value="design">Creative</option>
          </select>
        </label>
        <button type="submit" className="save-btn" disabled={busy || !form.url.trim()}>
          {busy ? <Loader2 size={15} className="spin" /> : <Plus size={15} />} Add
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          <CircleAlert size={14} /> {error}
        </p>
      )}
    </form>
  );
}
