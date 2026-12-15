'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Bookmark, Clock, History, Loader2, RotateCcw, X } from 'lucide-react';
import { normalizeDeck, visibleSlides, type Deck, type DeckVersion } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { cls } from './elements';
import { Thumb } from './Thumb';

const dayLabel = (d: Date) => {
  const today = new Date();
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
};
const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/**
 * Version history: named versions and autosaves, newest first. Pick one to preview its slides,
 * then restore it (the current state is kept as a version first, so a restore can be undone).
 */
export function HistoryDrawer({
  deck,
  onClose,
  beforeChange,
  onRestored,
}: {
  deck: Deck;
  onClose: () => void;
  /** Save pending edits before taking or restoring a version. */
  beforeChange: () => Promise<void>;
  onRestored: (deck: Deck) => void;
}) {
  const [versions, setVersions] = useState<DeckVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ version: DeckVersion; deck: Deck } | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<'save' | 'restore' | null>(null);

  const load = useCallback(() => {
    api
      .listVersions(deck.id)
      .then((v) => {
        setVersions(v);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, [deck.id]);
  useEffect(load, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pick = async (v: DeckVersion) => {
    if (picked?.version.id === v.id) return setPicked(null);
    setLoadingId(v.id);
    try {
      const res = await api.getVersion(deck.id, v.id);
      setPicked({ version: res.version, deck: normalizeDeck(res.deck) });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingId(null);
    }
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy('save');
    try {
      await beforeChange();
      await api.saveVersion(deck.id, name.trim());
      setName('');
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    if (!picked || busy) return;
    setBusy('restore');
    try {
      await beforeChange();
      const restored = await api.restoreVersion(deck.id, picked.version.id);
      onRestored(normalizeDeck(restored));
      setPicked(null);
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  // Group by day.
  const groups: { day: string; items: DeckVersion[] }[] = [];
  for (const v of versions ?? []) {
    const day = dayLabel(new Date(v.createdAt));
    const g = groups[groups.length - 1];
    if (g?.day === day) g.items.push(v);
    else groups.push({ day, items: [v] });
  }

  const preview = picked && visibleSlides(picked.deck);

  return (
    <div className="drawer-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="history-title">
        <header className="drawer-head">
          <History size={18} />
          <h2 id="history-title">Version history</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <form className="version-save" onSubmit={save}>
          <label htmlFor="version-name">Name this version</label>
          <div>
            <input
              id="version-name"
              className="field"
              placeholder="e.g. Sent to client"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
            />
            <button type="submit" className="primary-btn" disabled={!name.trim() || !!busy}>
              {busy === 'save' ? <Loader2 size={14} className="spin" /> : <Bookmark size={14} />} Save
            </button>
          </div>
          <small>Changes save automatically. A snapshot is also kept every 10 minutes while you edit.</small>
        </form>

        {error && <p className="drawer-error">{error}</p>}

        <div className="versions">
          <div className="version is-current">
            <span className="version-dot" />
            <div>
              <strong>Current version</strong>
              <small>What you see in the editor</small>
            </div>
          </div>
          {versions === null && !error && (
            <p className="drawer-empty">
              <Loader2 size={14} className="spin" /> Loading history…
            </p>
          )}
          {versions?.length === 0 && (
            <p className="drawer-empty">No versions yet. They appear as you edit, or when you name one above.</p>
          )}
          {groups.map((g) => (
            <section key={g.day}>
              <h3>{g.day}</h3>
              {g.items.map((v) => {
                const on = picked?.version.id === v.id;
                return (
                  <div key={v.id} className={cls('version', on && 'on', !v.auto && 'named')}>
                    <button type="button" className="version-row" onClick={() => pick(v)} aria-expanded={on}>
                      <span className="version-dot">{v.auto ? <Clock size={11} /> : <Bookmark size={11} />}</span>
                      <div>
                        <strong>{v.name || 'Autosave'}</strong>
                        <small>
                          {time(new Date(v.createdAt))} · {v.createdBy || 'Someone'} · {v.slides} slides
                        </small>
                      </div>
                      {loadingId === v.id && <Loader2 size={14} className="spin" />}
                    </button>
                    {on && preview && (
                      <div className="version-preview">
                        <div className="version-thumbs">
                          {preview.slice(0, 12).map((s, i) => (
                            <Thumb
                              key={s.id}
                              deck={picked.deck}
                              slide={s}
                              visible={preview}
                              number={i + 1}
                              width={112}
                            />
                          ))}
                          {preview.length > 12 && <span className="version-more">+{preview.length - 12}</span>}
                        </div>
                        <button type="button" className="primary-btn wide" onClick={restore} disabled={!!busy}>
                          {busy === 'restore' ? <Loader2 size={14} className="spin" /> : <RotateCcw size={14} />}{' '}
                          Restore this version
                        </button>
                        <small>Your current deck is saved as a version first, so you can switch back.</small>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      </aside>
    </div>
  );
}
