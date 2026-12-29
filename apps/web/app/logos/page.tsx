'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Moon, Plus, Search, Sun } from 'lucide-react';
import { LOGO_SCOPES, type LogoItem, type LogoScope } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { useKept } from '@/lib/deleteLater';
import { LibraryHead } from '@/components/app/LibraryHead';
import { SideNav } from '@/components/app/SideNav';
import { useAuth } from '@/lib/auth';
import { LogoEditor, SCOPE_LABEL } from '@/components/logos/LogoEditor';
import { cls } from '@/components/deck/elements';
import { useInkTone } from '@/lib/logos';
import { useTheme } from '@/lib/theme';

export default function LogosPage() {
  const canEdit = useAuth().can('pm');
  const [all, setLogos] = useState<LogoItem[] | null>(null);
  const logos = useKept('logo', all);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<LogoScope | ''>('');
  // The tiles start on the page color the app itself is in.
  const [theme] = useTheme();
  const [picked, setTone] = useState<'light' | 'dark' | null>(null);
  const tone = picked ?? theme;
  const [open, setOpen] = useState<LogoItem | 'new' | null>(null);

  useEffect(() => {
    api
      .listLogos()
      .then(setLogos)
      .catch((err) => setError((err as Error).message));
  }, []);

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
        <LibraryHead
          title="Logos"
          about="Client logos, each with a version for light and for dark slides."
          action={
            canEdit && (
              <button type="button" className="present-btn" onClick={() => setOpen('new')}>
                <Plus size={15} /> New logo
              </button>
            )
          }
        />

        <div className="lib-filters" role="search">
          <label className="lib-search">
            <Search size={15} />
            <input type="search" placeholder="Search clients, industries, tags…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search logos" />
          </label>
          <div className="tabs" role="radiogroup" aria-label="Group">
            {(['', ...LOGO_SCOPES] as const).map((s) => (
              <button key={s || 'all'} type="button" role="radio" aria-checked={scope === s} className="tab" onClick={() => setScope(s)}>
                {s ? SCOPE_LABEL[s] : 'All'}
              </button>
            ))}
          </div>
          <div className="seg" style={{ '--cols': 2 } as CSSProperties} role="radiogroup" aria-label="Preview on">
            <button type="button" role="radio" aria-checked={tone === 'light'} className={cls(tone === 'light' && 'on')} onClick={() => setTone('light')} title="Preview on light pages">
              <Sun size={14} />
            </button>
            <button type="button" role="radio" aria-checked={tone === 'dark'} className={cls(tone === 'dark' && 'on')} onClick={() => setTone('dark')} title="Preview on dark pages">
              <Moon size={14} />
            </button>
          </div>
        </div>

        {error && <p className="notice">{error}</p>}

        {logos?.length === 0 && <p className="empty">No logos yet. {canEdit ? 'Press “New logo” and upload the first client’s logo.' : 'They show here once a PM adds one.'}</p>}
        {logos && logos.length !== 0 && shown.length === 0 && <p className="empty">Nothing matches.</p>}
        {(logos === null ? !error : shown.length > 0) && (
          <ul className={cls('logo-wall', `on-${tone}`, logos === null && 'skeleton')}>
            {shown.map((l) => (
              <LogoCell key={l.id} logo={l} tone={tone} onOpen={canEdit ? () => setOpen(l) : undefined} />
            ))}
          </ul>
        )}
      </main>

      {open && (
        <LogoEditor
          key={open === 'new' ? 'new' : open.id}
          logo={open === 'new' ? null : open}
          onSaved={(l) => {
            setLogos((list) => [...(list ?? []).filter((x) => x.id !== l.id), l].sort((a, b) => a.name.localeCompare(b.name)));
            setOpen(null);
          }}
          onDeleted={() => setOpen(null)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

/** One logo on the wall; its name comes up when pointed at. Where its ink would vanish, its place takes the other color. */
function LogoCell({ logo: l, tone, onOpen }: { logo: LogoItem; tone: 'light' | 'dark'; onOpen?: () => void }) {
  const src = tone === 'dark' ? l.onDark || l.onLight : l.onLight || l.onDark;
  const ink = useInkTone(src);
  // No version for this swatch: the other one, tinted (white on dark), unless its ink already suits it.
  const tinted = tone === 'dark' ? !l.onDark && ink !== 'light' : false;
  const missing = !l.onDark ? 'No dark version' : !l.onLight ? 'No light version' : null;
  const flips = !tinted && ink === tone;
  return (
    <li className={cls('logo-cell', flips && 'is-flipped')}>
      <button type="button" onClick={onOpen} disabled={!onOpen} aria-label={l.name}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" loading="lazy" className={cls(tinted && 'is-tinted')} />
        {missing && <em>{missing}</em>}
        <span>
          <b>{l.name}</b>
          <small>{[l.industry, SCOPE_LABEL[l.scope]].filter(Boolean).join(' · ')}</small>
        </span>
      </button>
    </li>
  );
}
