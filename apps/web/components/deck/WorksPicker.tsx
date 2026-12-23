'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import { workInsertIndex, workSlides, type Deck, type Slide, type WorkItem } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { useKept } from '@/lib/deleteLater';
import { WorkThumb } from '@/components/works/WorkThumb';
import { cls } from './elements';

function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={cls('switch', on && 'on')}
      onClick={() => onChange(!on)}
    >
      <i />
    </button>
  );
}

/**
 * Deck → Case studies: switch works from the library on and off. On adds the work's
 * cover and gallery slides after the other case studies; off removes them.
 */
export function WorksPicker({ deck, onDeck, onGoTo }: { deck: Deck; onDeck: (next: Deck) => void; onGoTo?: (id: string) => void }) {
  const [all, setWorks] = useState<WorkItem[] | null>(null);
  const works = useKept('work', all);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    api
      .listWorks()
      .then(setWorks)
      .catch((err) => {
        // The library needs the database: say so plainly, keep the technical reason for the console.
        console.warn('Works library:', (err as Error).message);
        setError("The works library isn't available right now. Case studies from the template still work below.");
      });
  }, []);

  const inDeck = useMemo(() => {
    const m = new Map<string, Slide[]>();
    for (const s of deck.slides) if (s.workId) m.set(s.workId, [...(m.get(s.workId) ?? []), s]);
    return m;
  }, [deck.slides]);

  // Case studies that came with the template (not from the library): show / hide.
  const templateCases = deck.slides.filter((s) => s.block === 'caseStudy' && !s.workId);
  // Works removed from the library that this deck still shows.
  const orphans = [...inDeck.keys()].filter((id) => works && !works.some((w) => w.id === id));

  const toggle = (work: WorkItem, on: boolean) => {
    if (on) {
      const added = workSlides(work);
      const at = workInsertIndex(deck.slides);
      onDeck({ ...deck, slides: [...deck.slides.slice(0, at), ...added, ...deck.slides.slice(at)] });
      onGoTo?.(added[0].id);
    } else {
      remove(work.id);
    }
  };
  const remove = (id: string) => {
    if (deck.slides.every((s) => s.workId === id)) return;
    onDeck({ ...deck, slides: deck.slides.filter((s) => s.workId !== id) });
  };
  const setHidden = (id: string, hidden: boolean) =>
    onDeck({ ...deck, slides: deck.slides.map((s) => (s.id === id ? { ...s, hidden } : s)) });

  const term = q.trim().toLowerCase();
  const shown = (works ?? []).filter(
    (w) => !term || [w.name, w.client, w.industry, ...w.services].some((s) => s.toLowerCase().includes(term)),
  );
  // Works already in the deck first, then the rest.
  shown.sort((a, b) => Number(inDeck.has(b.id)) - Number(inDeck.has(a.id)));

  return (
    <div className="works-pick">
      {error && <small className="editbar-error">{error}</small>}
      {works === null && !error && <small className="works-pick-note">Loading works…</small>}
      {works?.length === 0 && (
        <small className="works-pick-note">
          No works yet. Add past projects on the Works page and they show up here.
        </small>
      )}
      {(works?.length ?? 0) > 6 && (
        <label className="lib-search works-pick-search">
          <Search size={14} />
          <input type="search" placeholder="Search works…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search works" />
        </label>
      )}
      <ul>
        {shown.map((w) => {
          const slides = inDeck.get(w.id);
          return (
            <li key={w.id} className={cls(slides && 'on')}>
              <button type="button" className="works-pick-main" onClick={() => (slides ? onGoTo?.(slides[0].id) : toggle(w, true))}>
                <WorkThumb work={w} />
                <span>
                  <strong>{w.name}</strong>
                  <small>{slides ? `${slides.length} slide${slides.length > 1 ? 's' : ''} in this deck` : w.client || w.industry}</small>
                </span>
              </button>
              <Switch on={!!slides} onChange={(on) => toggle(w, on)} label={`Show ${w.name}`} />
            </li>
          );
        })}
        {orphans.map((id) => {
          const slides = inDeck.get(id)!;
          return (
            <li key={id} className="on">
              <span className="works-pick-main">
                <span>
                  <strong>{slides[0].label.replace(/^Case · /, '')}</strong>
                  <small>No longer in the works library</small>
                </span>
              </span>
              <Switch on onChange={() => remove(id)} label="Remove these slides" />
            </li>
          );
        })}
        {templateCases.map((s) => (
          <li key={s.id} className={cls(!s.hidden && 'on')}>
            <button type="button" className="works-pick-main" onClick={() => onGoTo?.(s.id)}>
              <span>
                <strong>{s.label.replace(/^Case · /, '')}</strong>
                <small>From the deck template</small>
              </span>
            </button>
            <Switch on={!s.hidden} onChange={(on) => setHidden(s.id, !on)} label={`Show ${s.label}`} />
          </li>
        ))}
      </ul>
      <Link href="/works" target="_blank" className="works-pick-link">
        Manage works <ExternalLink size={12} />
      </Link>
    </div>
  );
}
