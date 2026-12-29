'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReferenceItem } from '@pm-deck/shared';
import { RefThumb, SERVICE_LABEL, Stars } from './parts';

const COLUMN = 340;
const GAP = 24;
/** The words under a picture, in px at a column's width: only to tell which column is shortest. */
const WORDS = 70;

/** A picture's height for its width, as far as we know before it loads. */
function tall(item: ReferenceItem): number {
  const b = item.sectionBox;
  if (item.customImage || !b?.width || item.shotStatus !== 'ready') return 0.62;
  return Math.min(1.5, b.height / b.width);
}

/** References on a wall: every section at its own height, hung in columns, the newest along the top. */
export function RefWall({ items, onOpen }: { items: ReferenceItem[]; onOpen: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setColumns(Math.max(1, Math.round((e.contentRect.width + GAP) / (COLUMN + GAP)))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const hung = useMemo(() => {
    const cols = Array.from({ length: columns }, () => ({ height: 0, items: [] as ReferenceItem[] }));
    for (const item of cols.length ? items : []) {
      const c = cols.reduce((a, b) => (b.height < a.height ? b : a));
      c.items.push(item);
      c.height += tall(item) * COLUMN + WORDS;
    }
    return cols;
  }, [items, columns]);
  return (
    <div className="ref-wall" ref={box}>
      {hung.map((c, i) => (
        <div key={i} className="ref-wall-col">
          {c.items.map((item) => (
            <button key={item.id} type="button" className="ref-hung" onClick={() => onOpen(item.id)}>
              <RefThumb item={item} />
              <span className="ref-hung-name">
                <b>{item.siteName}</b>
                <Stars value={item.rating} size={12} />
              </span>
              <small>{item.section || item.industry || SERVICE_LABEL[item.service]}</small>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
