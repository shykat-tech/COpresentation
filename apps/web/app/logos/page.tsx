'use client';

import { useEffect, useMemo, useState } from 'react';
import { Moon, Plus, Search, Sun } from 'lucide-react';
import { LOGO_SCOPES, type LogoItem, type LogoScope } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { SideNav } from '@/components/app/SideNav';
import { useAuth } from '@/lib/auth';
import { LogoEditor, SCOPE_LABEL } from '@/components/logos/LogoEditor';
import { cls } from '@/components/deck/elements';
import { useInkTone } from '@/lib/logos';

export default function LogosPage() {
  const canEdit = useAuth().can('pm');
  const [logos, setLogos] = useState<LogoItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<LogoScope | ''>('');
  const [tone, setTone] = useState<'light' | 'dark'>('light');
  const [open, setOpen] = useState<LogoItem | 'new' | null>(null);

  useEffect(() => {
    api
      .listLogos()
      .then(setLogos)
      .catch((err) => setError((err as Error).message));
  }, []);

  const industries = useMemo(() => [...new Set((logos ?? []).map((l) => l.industry).filter(Boolean))].sort(), [logos]);
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (logos ?? []).filter(
      (l) => (!scope || l.scope === scope) && (!term || [l.name, l.industry, ...l.tags].some((s) => s.toLowerCase().includes(term))),
    );
  }, [logos, q, scope]);

  return (
    <div className="app">
      <SideNav />
      <main className="page">
        <header className="page-head">
          <div>
            <h1>Logos</h1>
            <p>Our clients’ logos, with a version for light and for dark pages. Decks link to them: fix one here and every deck shows the fix.</p>
          </div>
          {canEdit && (
            <button type="button" className="present-btn" onClick={() => setOpen('new')}>
              <Plus size={15} /> New logo
            </button>
          )}
        </header>

        <div className="lib-filters" role="search">
          <label className="lib-search">
            <Search size={15} />
            <input type="search" placeholder="Search clients, industries, tags…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search logos" />
          </label>
          <div className="seg" role="radiogroup" aria-label="Group">
            {(['', ...LOGO_SCOPES] as const).map((s) => (
              <button key={s || 'all'} type="button" role="radio" aria-checked={scope === s} className={cls(scope === s && 'on')} onClick={() => setScope(s)}>
                {s ? SCOPE_LABEL[s] : 'All'}
              </button>
            ))}
          </div>
          <div className="seg" role="radiogroup" aria-label="Preview on">
            <button type="button" role="radio" aria-checked={tone === 'light'} className={cls(tone === 'light' && 'on')} onClick={() => setTone('light')} title="Preview on light pages">
              <Sun size={14} />
            </button>
            <button type="button" role="radio" aria-checked={tone === 'dark'} className={cls(tone === 'dark' && 'on')} onClick={() => setTone('dark')} title="Preview on dark pages">
              <Moon size={14} />
            </button>
          </div>
        </div>

        {error && <p className="notice">{error}</p>}

        <div className={cls('lib-grid logo-grid', `on-${tone}`)}>
          {logos === null && !error && [0, 1, 2, 3].map((i) => <div key={i} className="lib-card skeleton" />)}
          {logos?.length === 0 && <p className="empty">No logos yet. Add the first client with “New logo”.</p>}
          {logos?.length !== 0 && shown.length === 0 && logos && <p className="empty">Nothing matches.</p>}
          {shown.map((l) => (
            <LogoCard key={l.id} logo={l} tone={tone} onOpen={canEdit ? () => setOpen(l) : undefined} />
          ))}
        </div>
      </main>

      {open && (
        <LogoEditor
          key={open === 'new' ? 'new' : open.id}
          logo={open === 'new' ? null : open}
          industries={industries}
          onSaved={(l) => {
            setLogos((list) => [...(list ?? []).filter((x) => x.id !== l.id), l].sort((a, b) => a.name.localeCompare(b.name)));
            setOpen(null);
          }}
          onDeleted={(id) => {
            setLogos((list) => list?.filter((x) => x.id !== id) ?? null);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

/** One logo, previewed on a light or dark swatch (on the other one when its ink would vanish there). */
function LogoCard({ logo: l, tone, onOpen }: { logo: LogoItem; tone: 'light' | 'dark'; onOpen?: () => void }) {
  const src = tone === 'dark' ? l.onDark || l.onLight : l.onLight || l.onDark;
  const ink = useInkTone(src);
  // No version for this swatch: the other one, tinted (white on dark), unless its ink already suits it.
  const tinted = tone === 'dark' ? !l.onDark && ink !== 'light' : false;
  const missing = !l.onDark ? 'no dark version' : !l.onLight ? 'no light version' : null;
  return (
    <button type="button" className="lib-card logo-card" onClick={onOpen} disabled={!onOpen}>
      <span className={cls('logo-card-pic', tinted && 'is-tinted', !tinted && ink && `ink-${ink}`)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={`${l.name} logo`} loading="lazy" />
      </span>
      <span className="logo-card-body">
        <strong>{l.name}</strong>
        <small>{[l.industry, SCOPE_LABEL[l.scope], missing].filter(Boolean).join(' · ')}</small>
      </span>
    </button>
  );
}
