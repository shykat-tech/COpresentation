'use client';

import { useEffect, useRef, useState } from 'react';
import { CircleAlert, ExternalLink, Loader2, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import type { ReferenceItem, ReferencePatch, SectionBox, ServiceLine } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { RefThumb, Stars } from './parts';

interface Props {
  item: ReferenceItem;
  onChange: (item: ReferenceItem) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

/** Full-page screenshot with the blocks found on the page; click one to use it as the section image. */
function SectionPicker({ item, onChange }: { item: ReferenceItem; onChange: (item: ReferenceItem) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fine, setFine] = useState<SectionBox | null>(null);
  const page = item.pageSize;
  const current = item.sectionBox;

  useEffect(() => setFine(item.sectionBox ?? null), [item.sectionBox]);

  if (!item.screenshotUrl || !page) return null;
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;

  const apply = async (body: { index?: number; box?: SectionBox }) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await api.setReferenceSection(item.id, body));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const same = (a?: SectionBox, b?: SectionBox) => a && b && a.y === b.y && a.height === b.height;

  return (
    <section className="sec-picker">
      <div className="sec-picker-head">
        <h3>Section on the page</h3>
        <p>Click a block to use it instead, or fine-tune the edges below.</p>
      </div>
      <div className="sec-scroll">
        <div className="sec-page" style={{ aspectRatio: `${page.width} / ${page.height}` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.screenshotUrl} alt={`Full page of ${item.siteName}`} />
          {(item.sections ?? []).map((s, i) => (
            <button
              key={i}
              type="button"
              className={same(s.box, current) ? 'sec-box on' : 'sec-box'}
              style={{ top: pct(s.box.y, page.height), height: pct(s.box.height, page.height) }}
              title={s.heading || s.tag}
              disabled={busy}
              onClick={() => apply({ index: i })}
            >
              <span>{s.heading || s.tag}</span>
            </button>
          ))}
          {current && !(item.sections ?? []).some((s) => same(s.box, current)) && (
            <div
              className="sec-box on is-custom"
              style={{ top: pct(current.y, page.height), height: pct(current.height, page.height) }}
            />
          )}
        </div>
      </div>
      {fine && (
        <form
          className="sec-fine"
          onSubmit={(e) => {
            e.preventDefault();
            apply({ box: { ...fine, x: 0, width: page.width } });
          }}
        >
          <label>
            Top (px)
            <input
              className="field"
              type="number"
              min={0}
              max={page.height - 50}
              step={10}
              value={fine.y}
              onChange={(e) => setFine({ ...fine, y: Number(e.target.value) })}
            />
          </label>
          <label>
            Height (px)
            <input
              className="field"
              type="number"
              min={50}
              max={page.height}
              step={10}
              value={fine.height}
              onChange={(e) => setFine({ ...fine, height: Number(e.target.value) })}
            />
          </label>
          <button type="submit" className="tool-btn" disabled={busy || same(fine, current)}>
            {busy ? <Loader2 size={14} className="spin" /> : null} Apply
          </button>
        </form>
      )}
      {error && (
        <p className="form-error" role="alert">
          <CircleAlert size={14} /> {error}
        </p>
      )}
    </section>
  );
}

export function ReferenceDetail({ item, onChange, onDelete, onClose }: Props) {
  const [draft, setDraft] = useState(item);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'recapture' | 'delete' | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setDraft(item), [item]);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = async (patch: ReferencePatch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setBusy('save');
    setError(null);
    try {
      onChange(await api.updateReference(item.id, patch));
    } catch (err) {
      setError((err as Error).message);
      setDraft(item);
    } finally {
      setBusy(null);
    }
  };
  /** Save a text field when it loses focus, only if it changed. */
  const blurSave = (key: 'siteName' | 'siteType' | 'section' | 'industry' | 'notes') => () => {
    if ((draft[key] ?? '') !== (item[key] ?? '')) save({ [key]: draft[key] });
  };

  const recapture = async () => {
    setBusy('recapture');
    try {
      onChange(await api.recaptureReference(item.id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete ${item.siteName} from the library? Decks that already use it keep their image.`)) return;
    setBusy('delete');
    try {
      await api.deleteReference(item.id);
      onDelete(item.id);
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  };

  return (
    <div className="lib-detail-wrap" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="lib-detail" role="dialog" aria-modal="true" aria-label={`Reference: ${item.siteName}`}>
        <header className="lib-detail-head">
          <div>
            <h2>{item.siteName}</h2>
            <a href={item.url} target="_blank" rel="noreferrer">
              {item.url.replace(/^https?:\/\//, '').replace(/\/$/, '')} <ExternalLink size={12} />
            </a>
          </div>
          <button ref={closeRef} type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <RefThumb item={item} />
        {item.shotStatus === 'ready' && item.autoPicked && (
          <p className="fine-note">
            <Sparkles size={13} /> Picked automatically. Change it below if another part of the page is better.
          </p>
        )}
        {item.shotStatus === 'failed' && item.shotError && <p className="form-error">{item.shotError}</p>}

        <div className="lib-fields">
          <label>
            Site name
            <input
              className="field"
              value={draft.siteName}
              onChange={(e) => setDraft({ ...draft, siteName: e.target.value })}
              onBlur={blurSave('siteName')}
            />
          </label>
          <label>
            Section
            <input
              className="field"
              list="ref-sections"
              value={draft.section}
              onChange={(e) => setDraft({ ...draft, section: e.target.value })}
              onBlur={blurSave('section')}
            />
          </label>
          <label>
            Site type
            <input
              className="field"
              list="ref-site-types"
              value={draft.siteType}
              onChange={(e) => setDraft({ ...draft, siteType: e.target.value })}
              onBlur={blurSave('siteType')}
            />
          </label>
          <label>
            Industry
            <input
              className="field"
              list="ref-industries"
              value={draft.industry}
              onChange={(e) => setDraft({ ...draft, industry: e.target.value })}
              onBlur={blurSave('industry')}
            />
          </label>
          <label>
            Service
            <select
              className="field"
              value={draft.service}
              onChange={(e) => save({ service: e.target.value as ServiceLine })}
            >
              <option value="tech">Tech</option>
              <option value="design">Design</option>
            </select>
          </label>
          <div className="lib-field">
            Rating
            <Stars value={draft.rating} onChange={(rating) => save({ rating: rating ?? 0 })} size={16} />
          </div>
          <label className="wide">
            Notes
            <textarea
              className="field"
              rows={3}
              value={draft.notes}
              placeholder="Why it’s good, what to point out to the client…"
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              onBlur={blurSave('notes')}
            />
          </label>
        </div>
        <p className="lib-meta">
          Added by {item.addedBy || '—'} ·{' '}
          {new Date(item.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
          {busy === 'save' && ' · Saving…'}
        </p>
        {error && (
          <p className="form-error" role="alert">
            <CircleAlert size={14} /> {error}
          </p>
        )}

        {item.shotStatus === 'ready' && <SectionPicker item={item} onChange={onChange} />}

        <footer className="lib-detail-foot">
          <button type="button" className="tool-btn" onClick={recapture} disabled={busy !== null || item.shotStatus === 'pending'}>
            <RefreshCw size={14} className={busy === 'recapture' ? 'spin' : undefined} /> Retake screenshot
          </button>
          <button type="button" className="tool-btn danger" onClick={remove} disabled={busy !== null}>
            <Trash2 size={14} /> Delete
          </button>
        </footer>
      </aside>
    </div>
  );
}
