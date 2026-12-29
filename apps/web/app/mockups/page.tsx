'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { DEVICE_SCENES, MOCKUP_DEVICES, type DeviceScene, type MockupDevice, type MockupItem } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { useKept } from '@/lib/deleteLater';
import { LibraryHead } from '@/components/app/LibraryHead';
import { SideNav } from '@/components/app/SideNav';
import { useAuth } from '@/lib/auth';
import { sampleScreen, setMockupLibrary } from '@/lib/mockups';
import { Mockup } from '@/components/deck/Mockup';
import { MockupEditor } from '@/components/mockups/MockupEditor';

/** A photo on the wall, a sample site on its screen; its name shows on it when pointed at. */
function Hung({ scene, meta, width, height, onOpen }: { scene: DeviceScene; meta: string; width: number; height: number; onOpen?: () => void }) {
  const sample = useMemo(() => sampleScreen(scene.screen), [scene.screen]);
  const body = (
    <>
      <span className="photo-pic mockup-fit" style={{ ['--r' as string]: scene.w / scene.h }}>
        <Mockup frame={`scene:${scene.id}`} scene={scene} src={sample} alt="" />
      </span>
      <span className="photo-name">
        <b>{scene.label}</b>
        <small>{meta}</small>
      </span>
    </>
  );
  return (
    <li className="photo" style={{ width, height }}>
      {onOpen ? (
        <button type="button" onClick={onOpen}>
          {body}
        </button>
      ) : (
        <div>{body}</div>
      )}
    </li>
  );
}

const GAP = 10;

/**
 * Photos of any shape in full rows: splits them (in order) where the rows come closest to one comfortable height, then
 * each row takes the height that fills the width. Returns the height of each photo's row.
 */
function rowHeights(ratios: number[], width: number): number[] {
  const ideal = width < 700 ? width * 0.6 : Math.min(460, Math.max(260, width * 0.23));
  const heightOf = (from: number, to: number) => (width - GAP * (to - from - 1)) / ratios.slice(from, to).reduce((a, r) => a + r, 0);
  const best: { cost: number; from: number }[] = [{ cost: 0, from: 0 }];
  for (let to = 1; to <= ratios.length; to++) {
    best[to] = { cost: Infinity, from: 0 };
    for (let from = 0; from < to; from++) {
      const cost = best[from].cost + Math.log(heightOf(from, to) / ideal) ** 2;
      if (cost < best[to].cost) best[to] = { cost, from };
    }
  }
  const out: number[] = [];
  for (let to = ratios.length; to > 0; to = best[to].from) {
    // One or two photos alone don't grow over the whole window.
    const h = Math.min(heightOf(best[to].from, to), ideal * 1.45);
    for (let i = best[to].from; i < to; i++) out[i] = h;
  }
  return out;
}

export default function MockupsPage() {
  const canEdit = useAuth().can('pm');
  const [all, setItems] = useState<MockupItem[] | null>(null);
  const items = useKept('mockup', all);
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

  // One wall: the team's own first, then the built-in ones.
  const photos = [
    ...shown(items ?? []).map((m) => ({ scene: m as DeviceScene, meta: [label(m.device), m.addedBy && `by ${m.addedBy}`].filter(Boolean).join(', '), open: canEdit ? () => setOpen(m) : undefined })),
    ...shown(DEVICE_SCENES).map((s) => ({ scene: s, meta: `${label(s.device)}, built in`, open: undefined })),
  ];
  const wall = useRef<HTMLUListElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!wall.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(wall.current);
    return () => ro.disconnect();
  }, []);
  const ready = width > 0 && (items !== null || error !== null);
  const heights = ready ? rowHeights(photos.map((p) => p.scene.w / p.scene.h), width) : [];

  return (
    <div className="app">
      <SideNav />
      <main className="page">
        <LibraryHead
          title="Mockups"
          about="Device photos that hold your screens."
          action={
            canEdit && (
              <button type="button" className="present-btn" onClick={() => setOpen('new')}>
                <Plus size={15} /> New mockup
              </button>
            )
          }
        />

        <div className="photo-tools">
          <div className="tabs" role="group" aria-label="Device">
            {[{ value: 'all' as const, label: 'All' }, ...devices].map((d) => (
              <button key={d.value} type="button" className="tab" aria-pressed={device === d.value} onClick={() => setDevice(d.value)}>
                {d.label}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="notice">{error}</p>}

        <ul className="photo-wall" ref={wall}>
          {!ready && [2.2, 1.4, 1.4, 2.2].map((r, i) => <li key={i} className="photo skeleton" style={{ flex: `${r} 1 ${r * 16}%`, height: 320 }} />)}
          {ready &&
            photos.map((p, i) => (
              // Rounded down, so a row never breaks over a fraction of a pixel.
              <Hung key={p.scene.id} scene={p.scene} meta={p.meta} height={heights[i]} width={Math.floor(((heights[i] * p.scene.w) / p.scene.h) * 10) / 10} onOpen={p.open} />
            ))}
        </ul>
      </main>

      {open && (
        <MockupEditor
          key={open === 'new' ? 'new' : open.id}
          mockup={open === 'new' ? null : open}
          onSaved={(m) => {
            change([m, ...(all ?? []).filter((x) => x.id !== m.id)]);
            setOpen(null);
          }}
          onDeleted={() => setOpen(null)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
