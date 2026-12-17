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
            <h1>Brand kits</h1>
            <p>Each client’s colors, fonts and logos. Apply one to a deck in a click; its colors show in every color picker.</p>
          </div>
          {canEdit && (
            <button type="button" className="present-btn" onClick={() => setOpen('new')}>
              <Plus size={15} /> New brand kit
            </button>
          )}
        </header>
        <div className="lib-grid kit-grid">
          {kits === null && [0, 1, 2].map((i) => <div key={i} className="lib-card skeleton" />)}
          {kits?.length === 0 && <p className="empty">No brand kits yet. Make the first one with “New brand kit”.</p>}
          {kits?.map((k) => (
            <button key={k.id} type="button" className="lib-card kit-card" onClick={() => canEdit && setOpen(k)} disabled={!canEdit}>
              <div className="kit-card-colors">
                {k.colors.slice(0, 6).map((c, i) => (
                  <span key={i} style={{ background: c.hex }} title={`${c.name} ${c.hex}`} />
                ))}
                {k.logos[0] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={k.logos[0].src} alt="" />
                )}
              </div>
              <div className="mockup-card-body">
                <strong>{k.name}</strong>
                <span>
                  {[
                    k.fonts.display && fontById(k.fonts.display)?.label,
                    k.fonts.body && fontById(k.fonts.body)?.label,
                    `${k.colors.length} colors`,
                    k.logos.length && `${k.logos.length} logo${k.logos.length > 1 ? 's' : ''}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
            </button>
          ))}
        </div>
      </main>
      {open && (
        <BrandKitEditor
          key={open === 'new' ? 'new' : open.id}
          kit={open === 'new' ? null : open}
          onSaved={(k) => {
            setBrandKits([k, ...(kits ?? []).filter((x) => x.id !== k.id)]);
            setOpen(null);
          }}
          onDeleted={(id) => {
            setBrandKits((kits ?? []).filter((x) => x.id !== id));
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
