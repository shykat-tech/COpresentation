'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { BrandKit } from '@pm-deck/shared';
import { SideNav } from '@/components/app/SideNav';
import { BrandBand } from '@/components/brand/BrandBand';
import { BrandKitEditor } from '@/components/brand/BrandKitEditor';
import { useAuth } from '@/lib/auth';
import { useColorLight } from '@/lib/useRoomLight';
import { setBrandKits, useBrandKits } from '@/lib/brandKits';

/** Every client's brand as a tall band of its color, side by side; the one pointed at opens up and lights the page. */
export default function BrandKitsPage() {
  const canEdit = useAuth().can('pm');
  const kits = useBrandKits();
  const [open, setOpen] = useState<BrandKit | 'new' | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const now = kits?.find((k) => k.id === pointed) ?? kits?.[0];
  useColorLight(now?.colors[0]?.hex);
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
          <ul className="bands">
            {kits.map((k) => (
              <BrandBand key={k.id} kit={k} open={k === now} onPoint={() => setPointed(k.id)} onEdit={canEdit ? () => setOpen(k) : undefined} />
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
