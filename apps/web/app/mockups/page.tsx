'use client';

import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { DEVICE_SCENES, MOCKUP_DEVICES, type DeviceScene, type MockupDevice, type MockupItem } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { SideNav } from '@/components/app/SideNav';
import { useAuth } from '@/lib/auth';
import { sampleScreen, setMockupLibrary } from '@/lib/mockups';
import { Mockup } from '@/components/deck/Mockup';
import { MockupEditor } from '@/components/mockups/MockupEditor';
import { cls } from '@/components/deck/elements';

/** One mockup with a sample site on its screen. */
function MockupCard({ scene, meta, onOpen }: { scene: DeviceScene; meta: string; onOpen?: () => void }) {
  const sample = useMemo(() => sampleScreen(scene.screen), [scene.screen]);
  const body = (
    <>
      <div className="mockup-card-art mockup-fit" style={{ ['--r' as string]: scene.w / scene.h }}>
        <Mockup frame={`scene:${scene.id}`} scene={scene} src={sample} alt="" />
      </div>
      <div className="mockup-card-body">
        <strong>{scene.label}</strong>
        <span>{meta}</span>
      </div>
    </>
  );
  return onOpen ? (
    <button type="button" className="lib-card mockup-card" onClick={onOpen}>
      {body}
    </button>
  ) : (
    <div className="lib-card mockup-card">{body}</div>
  );
}

export default function MockupsPage() {
  const canEdit = useAuth().can('pm');
  const [items, setItems] = useState<MockupItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [device, setDevice] = useState<MockupDevice | 'all'>('all');
  const [open, setOpen] = useState<MockupItem | 'new' | null>(null);

  useEffect(() => {
    api
      .listMockups()
      .then(setItems)
      .catch((err) => setError((err as Error).message));
  }, []);
  // Decks open in this tab see library changes without a reload.
  const change = (next: MockupItem[]) => {
    setItems(next);
    setMockupLibrary(next);
  };

  const label = (d: MockupDevice) => MOCKUP_DEVICES.find((x) => x.value === d)?.label ?? d;
  const devices = MOCKUP_DEVICES.filter((d) => DEVICE_SCENES.some((s) => s.device === d.value) || items?.some((m) => m.device === d.value));
  const shown = <T extends DeviceScene>(list: T[]) => (device === 'all' ? list : list.filter((m) => m.device === device));

  return (
    <div className="app">
      <SideNav />
      <main className="page">
        <header className="page-head">
          <div>
            <h1>Mockups</h1>
            <p>Device photos that pictures on slides sit in. Add your own: a PNG with the screen erased, and the screen is found for you.</p>
          </div>
          {canEdit && (
            <button type="button" className="present-btn" onClick={() => setOpen('new')}>
              <Plus size={15} /> New mockup
            </button>
          )}
        </header>

        <div className="mockup-filters" role="group" aria-label="Device">
          {[{ value: 'all' as const, label: 'All' }, ...devices].map((d) => (
            <button key={d.value} type="button" className={cls('mockup-chip', device === d.value && 'on')} onClick={() => setDevice(d.value)}>
              {d.label}
            </button>
          ))}
        </div>

        {error && <p className="notice">{error}</p>}

        <h2 className="mockup-section">Library</h2>
        <div className="lib-grid mockup-grid">
          {items === null && !error && [0, 1, 2].map((i) => <div key={i} className="lib-card skeleton" />)}
          {items?.length === 0 && <p className="empty">No mockups added yet. Add the first one with “New mockup”.</p>}
          {items && items.length > 0 && shown(items).length === 0 && <p className="empty">No {label(device as MockupDevice).toLowerCase()} mockups yet.</p>}
          {items &&
            shown(items).map((m) => (
              <MockupCard
                key={m.id}
                scene={m}
                meta={[label(m.device), m.addedBy && `added by ${m.addedBy}`].filter(Boolean).join(' · ')}
                onOpen={canEdit ? () => setOpen(m) : undefined}
              />
            ))}
        </div>

        <h2 className="mockup-section">Built in</h2>
        <div className="lib-grid mockup-grid">
          {shown(DEVICE_SCENES).map((s) => (
            <MockupCard key={s.id} scene={s} meta={label(s.device)} />
          ))}
          {shown(DEVICE_SCENES).length === 0 && <p className="empty">None built in for this device.</p>}
        </div>
      </main>

      {open && (
        <MockupEditor
          key={open === 'new' ? 'new' : open.id}
          mockup={open === 'new' ? null : open}
          onSaved={(m) => {
            change([m, ...(items ?? []).filter((x) => x.id !== m.id)]);
            setOpen(null);
          }}
          onDeleted={(id) => {
            change((items ?? []).filter((x) => x.id !== id));
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
