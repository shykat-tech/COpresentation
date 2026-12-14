'use client';

import { useState } from 'react';
import { ExternalLink, LibraryBig, Trash2, X } from 'lucide-react';
import type { Content, ContentNode, RefTier, ReferenceItem, TextElement } from '@pm-deck/shared';
import { ReferencePicker } from '@/components/library/ReferencePicker';
import { useSlide } from '../context';
import { Art, cls, Ico, Img, T } from '../elements';
import { layoutOf } from '../layouts';

export function Brief() {
  const { get } = useSlide();
  const cards = (get<Content[]>('cards') ?? []) as Content[];
  return (
    <div className="b-brief">
      <div className="stagger">
        <T p="eyebrow" className="eyebrow" />
        <T p="title" as="h2" className="display" />
        <T p="intro" className="lead" />
      </div>
      <div className="cards-3 stagger">
        {cards.map((_, i) => (
          <article key={i} className="card brief-card">
            <T p={`cards.${i}.name`} as="h3" className="card-title" />
            <span className="eyebrow">They ask</span>
            <T p={`cards.${i}.ask`} />
            <span className="eyebrow">They land on</span>
            <T p={`cards.${i}.land`} />
            <span className="eyebrow">We want them to</span>
            <T p={`cards.${i}.want`} />
          </article>
        ))}
      </div>
    </div>
  );
}

export function Tone() {
  const { get } = useSlide();
  const options = (get<Content[]>('options') ?? []) as Content[];
  return (
    <div className="b-tone">
      <div className="stagger">
        <T p="eyebrow" className="eyebrow" />
        <T p="title" as="h2" className="display" />
      </div>
      <div className="cards-2 stagger">
        {options.map((_, i) => (
          <article key={i} className="card tone-card">
            <T p={`options.${i}.label`} className="eyebrow" />
            <T p={`options.${i}.desc`} className="card-title" />
            <T p={`options.${i}.quote`} className="tone-quote" />
          </article>
        ))}
      </div>
      <div className="tone-note">
        <T p="noteLabel" className="eyebrow" />
        <T p="note" className="tone-note-text" />
      </div>
    </div>
  );
}

export function WhatWeBuild() {
  const { get, update, editable } = useSlide();
  const options = (get<Content[]>('options') ?? []) as Content[];
  return (
    <div className="b-build">
      <div className="stagger">
        <T p="eyebrow" className="eyebrow" />
        <T p="title" as="h2" className="display" />
        <T p="intro" className="lead" />
      </div>
      <div className="cards-3 stagger">
        {options.map((o, i) => (
          <article key={i} className={cls('card build-card', o.chosen ? 'is-chosen' : 'is-dim')}>
            <Ico p={`options.${i}.icon`} size={30} />
            <T p={`options.${i}.name`} as="h3" className="card-title" />
            <T p={`options.${i}.desc`} />
            {o.chosen && <span className="badge">Recommended</span>}
            {editable && !o.chosen && (
              <button
                type="button"
                className="mini-btn"
                onClick={() =>
                  update(
                    'options',
                    options.map((x, j) => ({ ...x, chosen: j === i })),
                  )
                }
              >
                Recommend this
              </button>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

/** Stat cards, e.g. the "Speed" COfactor. */
export function Features() {
  const { get } = useSlide();
  const cards = (get<Content[]>('cards') ?? []) as Content[];
  return (
    <div className="b-features">
      <div className="stagger">
        <T p="eyebrow" className="eyebrow" />
        <T p="title" as="h2" className="display" />
      </div>
      <div className="cards-3 stagger">
        {cards.map((_, i) => (
          <article key={i} className="card feature-card">
            <Ico p={`cards.${i}.icon`} size={40} />
            <T p={`cards.${i}.value`} className="feature-value" />
            <T p={`cards.${i}.desc`} />
          </article>
        ))}
      </div>
    </div>
  );
}

/** Title + points + line art, e.g. "Mobile first". */
export function Feature() {
  const { get } = useSlide();
  const points = (get<TextElement[]>('points') ?? []) as TextElement[];
  return (
    <div className="b-feature">
      <div className="stagger feature-copy">
        <T p="eyebrow" className="eyebrow" />
        <T p="title" as="h2" className="display" />
        <ul className="points">
          {points.map((_, i) => (
            <li key={i}>
              <T p={`points.${i}`} as="span" />
            </li>
          ))}
        </ul>
      </div>
      <div className="feature-art">
        <Art p="art" />
      </div>
    </div>
  );
}

// ---------- References ----------

const TIERS: RefTier[] = ['primary', 'secondary', 'tertiary'];

function RefCard({ i, compact }: { i: number; compact?: boolean }) {
  const { get, update, editable, select } = useSlide();
  const ref = get<Content>(`refs.${i}`) as Content | undefined;
  if (!ref) return null;
  const url = String(ref.url ?? '');
  return (
    <article className={cls('ref-card', compact && 'is-compact')}>
      <Img p={`refs.${i}.image`} label={(ref.section as TextElement)?.value} />
      <div className="ref-meta">
        <T p={`refs.${i}.section`} className="ref-section" />
        <div className="ref-row">
          <T p={`refs.${i}.site`} as="span" className="ref-site" />
          <span className="ref-type">{String(ref.siteType ?? '')}</span>
          {url && (
            <a href={url} target="_blank" rel="noreferrer" className="ref-link" onClick={(e) => e.stopPropagation()}>
              Open live <ExternalLink size={12} />
            </a>
          )}
        </div>
        {editable && (
          <div className="ref-internal">
            <span>Added by {String(ref.addedBy ?? '—')}</span>
            <select
              value={String(ref.tier)}
              onChange={(e) => update(`refs.${i}.tier`, e.target.value)}
              aria-label="Reference tier"
            >
              {TIERS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="ref-remove"
              aria-label="Remove this reference from the slide"
              title="Remove from slide"
              onClick={(e) => {
                e.stopPropagation();
                select(null);
                const refs = (get<Content[]>('refs') ?? []) as Content[];
                update('refs', refs.filter((_, j) => j !== i) as ContentNode);
              }}
            >
              <Trash2 size={13} />
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

/** Slide content for a library reference: its section shot becomes the slide image. */
function fromLibrary(item: ReferenceItem, tier: RefTier): Content {
  return {
    refId: item.id,
    tier,
    siteType: item.siteType,
    url: item.url,
    addedBy: item.addedBy,
    site: { kind: 'text', role: 'label', value: item.siteName },
    section: { kind: 'text', role: 'subtitle', value: item.section || 'Section' },
    image: { kind: 'image', src: item.sectionUrl ?? '', alt: `${item.siteName}: ${item.section}`, frame: 'browser' },
  };
}

export function References() {
  const { get, update, editable, deck, slide } = useSlide();
  const { variant } = layoutOf(slide);
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const refs = (get<Content[]>('refs') ?? []) as Content[];
  const byTier = (tier: RefTier) => refs.map((r, i) => ({ r, i })).filter(({ r }) => r.tier === tier);
  const primary = byTier('primary');
  const extra = [...byTier('secondary'), ...byTier('tertiary')];

  return (
    <div className="b-refs">
      <div className="refs-head">
        <div className="stagger">
          <T p="eyebrow" className="eyebrow" />
          <T p="title" as="h2" className="display" />
          <T p="intro" className="lead" />
        </div>
        <div className="refs-actions">
          {editable && (
            <button
              type="button"
              className="ghost-btn"
              onClick={(e) => {
                e.stopPropagation();
                setPicking(true);
              }}
            >
              <LibraryBig size={15} /> Add from library
            </button>
          )}
          {extra.length > 0 && (
            <button type="button" className="ghost-btn" onClick={() => setOpen(true)}>
              More references <span className="count">{extra.length}</span>
            </button>
          )}
        </div>
      </div>
      {picking && (
        <ReferencePicker
          industry={deck.client.industry}
          service={slide.service === 'tech' || slide.service === 'design' ? slide.service : undefined}
          used={refs.map((r) => String(r.refId ?? '')).filter(Boolean)}
          defaultTier={primary.length < 3 ? 'primary' : 'secondary'}
          onPick={(item, tier) => update('refs', [...refs, fromLibrary(item, tier)] as ContentNode)}
          onClose={() => setPicking(false)}
        />
      )}
      {variant === 'showcase' && primary.length > 1 ? (
        <div className="ref-showcase stagger">
          <RefCard i={primary[0].i} />
          <div className="ref-showcase-side">
            {primary.slice(1).map(({ i }) => (
              <RefCard key={i} i={i} compact />
            ))}
          </div>
        </div>
      ) : (
        <div className={cls('ref-grid stagger', `n-${Math.min(primary.length, 3)}`)}>
          {primary.map(({ i }) => (
            <RefCard key={i} i={i} />
          ))}
        </div>
      )}

      {open && (
        <div className="ref-drawer" role="dialog" aria-label="More references">
          <div className="ref-drawer-head">
            <h3>More references</h3>
            <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Close">
              <X size={18} />
            </button>
          </div>
          {(['secondary', 'tertiary'] as RefTier[]).map((tier) => {
            const list = byTier(tier);
            if (!list.length) return null;
            return (
              <section key={tier}>
                <h4 className="eyebrow">{tier === 'secondary' ? 'Secondary' : 'More (tertiary)'}</h4>
                <div className="ref-drawer-grid">
                  {list.map(({ i }) => (
                    <RefCard key={i} i={i} compact />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
