'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Search, X } from 'lucide-react';
import { api, type StockPhoto } from '@/lib/api';
import { cls } from './elements';

export interface PickedPhoto {
  src: string;
  alt: string;
}

const UNSPLASH = 'https://unsplash.com/?utm_source=copresentation&utm_medium=referral';
const SUGGEST = ['Office', 'Team meeting', 'Technology', 'Abstract', 'Architecture', 'Nature', 'Food', 'Shopping'];

/** Unsplash search (through the API, which holds the key). Picking a photo reports the download to Unsplash, as their guidelines ask. */
export function StockPhotoDialog({ onPick, onClose, initial = '' }: { onPick: (p: PickedPhoto) => void; onClose: () => void; initial?: string }) {
  const [q, setQ] = useState(initial);
  const [orientation, setOrientation] = useState<'' | 'landscape' | 'portrait' | 'squarish'>('');
  const [items, setItems] = useState<StockPhoto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState<boolean | null>(null);
  const reqId = useRef(0);

  useEffect(() => {
    api.stockStatus().then(
      (s) => setReady(s.unsplash),
      () => setReady(false),
    );
  }, []);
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

  const search = async (query: string, p = 1) => {
    if (!query.trim()) return;
    const id = ++reqId.current;
    setBusy(true);
    setError(null);
    try {
      const r = await api.stockSearch(query.trim(), p, orientation || undefined);
      if (id !== reqId.current) return;
      setItems((l) => (p === 1 ? r.results : [...l, ...r.results]));
      setTotal(r.total);
      setPage(p);
    } catch (e) {
      if (id === reqId.current) setError((e as Error).message);
    } finally {
      if (id === reqId.current) setBusy(false);
    }
  };
  useEffect(() => {
    if (ready && q.trim()) void search(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, orientation]);

  const pick = (p: StockPhoto) => {
    void api.stockUse(p.download).catch(() => {});
    onPick({ src: p.src, alt: `${p.alt ? `${p.alt} · ` : ''}Photo by ${p.author} on Unsplash` });
    onClose();
  };

  return createPortal(
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal stock-dialog" role="dialog" aria-modal="true" aria-label="Photos">
        <header className="modal-head">
          <div>
            <h2>Photos</h2>
            <p>
              Free photos from{' '}
              <a href={UNSPLASH} target="_blank" rel="noreferrer">
                Unsplash
              </a>
              . The photographer’s credit is kept with the picture.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body stock-body">
          {ready === false ? (
            <p className="notice">
              Photo search isn’t set up yet: add <code>UNSPLASH_ACCESS_KEY</code> to <code>apps/api/.env</code> and restart the API.
            </p>
          ) : (
            <>
              <form
                className="stock-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  void search(q);
                }}
              >
                <Search size={15} />
                <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search photos, e.g. modern office" />
                <select className="field" value={orientation} onChange={(e) => setOrientation(e.target.value as typeof orientation)} aria-label="Shape">
                  <option value="">Any shape</option>
                  <option value="landscape">Landscape</option>
                  <option value="portrait">Portrait</option>
                  <option value="squarish">Square</option>
                </select>
              </form>
              {!items.length && !busy && (
                <div className="stock-suggest">
                  {SUGGEST.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="chip"
                      onClick={() => {
                        setQ(s);
                        void search(s);
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
              {error && <p className="notice">{error}</p>}
              <div className="stock-grid">
                {items.map((p) => (
                  <figure key={p.id} className="stock-cell">
                    <button
                      type="button"
                      className="stock-item"
                      style={{ background: p.color }}
                      onClick={() => pick(p)}
                      title={p.alt || 'Use this photo'}
                    >
                      <img src={p.thumb} alt={p.alt} loading="lazy" />
                    </button>
                    <figcaption className="stock-credit">
                      Photo by{' '}
                      <a href={p.authorUrl} target="_blank" rel="noreferrer">
                        {p.author}
                      </a>{' '}
                      on{' '}
                      <a href={UNSPLASH} target="_blank" rel="noreferrer">
                        Unsplash
                      </a>
                    </figcaption>
                  </figure>
                ))}
              </div>
              {busy && (
                <div className="stock-more">
                  <Loader2 size={16} className="spin" />
                </div>
              )}
              {!busy && items.length > 0 && items.length < total && (
                <button type="button" className={cls('tool-btn', 'stock-more')} onClick={() => search(q, page + 1)}>
                  More photos
                </button>
              )}
              {!busy && q && !items.length && !error && total === 0 && reqId.current > 0 && <p className="cmt-empty">No photos found.</p>}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
