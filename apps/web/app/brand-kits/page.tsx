'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { fontById, type BrandKit } from '@pm-deck/shared';
import { SideNav } from '@/components/app/SideNav';
import { BrandKitEditor } from '@/components/brand/BrandKitEditor';
import { useAuth } from '@/lib/auth';
import { setBrandKits, useBrandKits } from '@/lib/brandKits';

export default function BrandKitsPage() {
  const canEdit = useAuth().can('pm');
  const kits = useBrandKits();
  const [open, setOpen] = useState<BrandKit | 'new' | null>(null);
  return (
    <div className="app">
      <SideNav />
      <main className="page">
        <header className="page-head">
          <div>
            <h1>Client brands</h1>
            <p>Each client’s colors, fonts and logos. Pick one inside a deck and the whole deck follows.</p>
          </div>
          {canEdit && (
            <button type="button" className="present-btn" onClick={() => setOpen('new')}>
              <Plus size={17} /> New brand
            </button>
          )}
        </header>
        {kits === null && <div className="activity-skeleton" />}
        {kits?.length === 0 && <p className="empty">No client brands yet.{canEdit && ' Make the first one with “New brand”.'}</p>}
        {!!kits?.length && (
          <ul className="brands">
            {kits.map((k) => (
              <li key={k.id}>
                <button type="button" onClick={() => setOpen(k)} disabled={!canEdit} aria-label={`Edit the brand of ${k.name}`}>
                  <b>{k.name}</b>
                  <span className="kit-swatches">
                    {k.colors.slice(0, 6).map((c, i) => (
                      <span key={i} style={{ background: c.hex }} title={`${c.name} ${c.hex}`} />
                    ))}
                  </span>
                  <span className="brand-fonts">
                    {[k.fonts.display && fontById(k.fonts.display)?.label, k.fonts.body && k.fonts.body !== k.fonts.display && fontById(k.fonts.body)?.label].filter(Boolean).join(', ') || 'No fonts yet'}
                  </span>
                  <span className="brand-logo">
                    {k.logos[0] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={k.logos[0].src} alt={`${k.name} logo`} />
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
      {open && (
        <BrandKitEditor
          key={open === 'new' ? 'new' : open.id}
          kit={open === 'new' ? null : open}
          onSaved={(k) => {
            setBrandKits([k, ...(kits ?? []).filter((x) => x.id !== k.id)]);
            setOpen(null);
          }}
          onDeleted={() => setOpen(null)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
