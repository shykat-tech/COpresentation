'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search, X } from 'lucide-react';
import { LOGO_SCOPES, logosFor, type LogoItem, type LogoScope } from '@pm-deck/shared';
import { useInkTone, useLogos } from '@/lib/logos';
import { cls } from '@/components/deck/elements';
import { SCOPE_LABEL } from './LogoEditor';

/**
 * Pick logos from the library. `multiple`: tick several, then add them all (the Clientele slide); otherwise a click
 * picks one. `industry` puts clients in that industry first; `have` = logo ids already on the slide (marked).
 */
export function LogoPicker({
  onPick,
  onClose,
  multiple,
  industry = '',
  have = [],
  tone = 'light',
}: {
  onPick: (logos: LogoItem[]) => void;
  onClose: () => void;
  multiple?: boolean;
  industry?: string;
  have?: string[];
  tone?: 'light' | 'dark';
}) {
  const [logos, error] = useLogos();
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<LogoScope | ''>('');
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return logosFor(logos ?? [], industry).filter(
      (l) => (!scope || l.scope === scope) && (!term || [l.name, l.industry, ...l.tags].some((s) => s.toLowerCase().includes(term))),
    );
  }, [logos, q, scope, industry]);

  const click = (l: LogoItem) => {
    if (!multiple) return onPick([l]);
    setPicked((p) => (p.includes(l.id) ? p.filter((x) => x !== l.id) : [...p, l.id]));
  };

  return createPortal(
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal logo-picker" role="dialog" aria-modal="true" aria-label="Logo library">
        <div className="modal-head">
          <div>
            <h3>Logo library</h3>
            <p>{multiple ? 'Tick the clients to add. ' : ''}Linked: a fix in the library shows up in this deck too.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div className="logo-picker-tools">
            <label className="lib-search">
              <Search size={14} />
              <input autoFocus type="search" placeholder="Search clients, industries…" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <div className="seg">
              {(['', ...LOGO_SCOPES] as const).map((s) => (
                <button key={s || 'all'} type="button" className={cls(scope === s && 'on')} onClick={() => setScope(s)}>
                  {s ? SCOPE_LABEL[s] : 'All'}
                </button>
              ))}
            </div>
          </div>
          {error && <p className="notice">{error}</p>}
          {logos?.length === 0 && (
            <p className="empty">
              The library is empty. Add logos on the <a href="/logos" target="_blank" rel="noreferrer">Logos</a> page.
            </p>
          )}
          <div className={cls('logo-picker-grid', `on-${tone}`)}>
            {logos === null && !error && <p className="empty">Loading…</p>}
            {shown.map((l) => (
              <PickTile key={l.id} logo={l} tone={tone} on={picked.includes(l.id)} had={have.includes(l.id)} onClick={() => click(l)} />
            ))}
          </div>
        </div>
        {multiple && (
          <div className="scene-code-foot">
            <span className="muted">{picked.length ? `${picked.length} selected` : 'Nothing selected'}</span>
            <button type="button" className="tool-btn" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="primary-btn"
              disabled={!picked.length}
              onClick={() => onPick(picked.map((id) => logos!.find((l) => l.id === id)!).filter(Boolean))}
            >
              Add {picked.length || ''} logo{picked.length === 1 ? '' : 's'}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function PickTile({ logo: l, tone, on, had, onClick }: { logo: LogoItem; tone: 'light' | 'dark'; on: boolean; had: boolean; onClick: () => void }) {
  const src = tone === 'dark' ? l.onDark || l.onLight : l.onLight || l.onDark;
  const ink = useInkTone(src);
  const tinted = tone === 'dark' && !l.onDark && ink !== 'light';
  return (
    <button
      type="button"
      className={cls('lib-logo-tile', on && 'on', had && 'is-had', tinted && 'is-tinted', !tinted && ink && `ink-${ink}`)}
      onClick={onClick}
      title={[l.name, l.industry].filter(Boolean).join(' · ')}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" loading="lazy" />
      <span>{l.name}</span>
      {(on || had) && (
        <i className="logo-pick-check">
          <Check size={11} />
        </i>
      )}
    </button>
  );
}
