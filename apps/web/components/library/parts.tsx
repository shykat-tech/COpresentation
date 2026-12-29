'use client';

import { CircleAlert, Loader2, Star } from 'lucide-react';
import type { ReferenceItem, ServiceLine } from '@pm-deck/shared';

export const SERVICE_LABEL: Record<ServiceLine, string> = { tech: 'Tech', design: 'Creative' };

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
        <span>Couldn’t take the screenshot</span>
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

/** The site, its rating, and one line on what it shows; the rest (who added it, the live link, notes) is one click away. */
export function RefCardBody({ item }: { item: ReferenceItem }) {
  const about = [...new Set([item.section, item.industry || item.siteType].filter(Boolean))].join(' · ');
  return (
    <div className="lib-card-body">
      <div className="lib-card-top">
        <strong title={item.siteName}>{item.siteName}</strong>
        <Stars value={item.rating} size={12} />
      </div>
      <span className="lib-card-about" title={about}>
        {about || SERVICE_LABEL[item.service]}
      </span>
    </div>
  );
}
