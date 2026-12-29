'use client';

import { FormEvent, useEffect, useState } from 'react';
import { CircleAlert, Loader2, X } from 'lucide-react';
import type { NewReferenceInput, ServiceLine } from '@pm-deck/shared';
import { refreshOptions } from '@/lib/options';
import { OptionInput } from '@/components/OptionInput';
import { SERVICE_LABEL } from './parts';

const EMPTY: NewReferenceInput = { url: '', siteName: '', siteType: '', section: '', industry: '', service: 'tech' };

/** New reference: a link (all it needs), and the tags that make it easy to find. The screenshot is taken after it closes. */
export function NewReferenceDialog({ onAdd, onClose }: { onAdd: (input: NewReferenceInput) => Promise<void>; onClose: () => void }) {
  const [form, setForm] = useState<NewReferenceInput>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<NewReferenceInput>) => {
    setError(null);
    setForm((f) => ({ ...f, ...patch }));
  };

  useEffect(() => {
    // a field's open list takes Escape first and stops it there
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    let url = form.url.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    setBusy(true);
    setError(null);
    try {
      await onAdd({ ...form, url });
      refreshOptions();
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <form className="modal new-ref" role="dialog" aria-modal="true" aria-labelledby="new-ref-title" onSubmit={submit}>
        <header className="modal-head">
          <div>
            <h2 id="new-ref-title">New reference</h2>
            <p>Paste a link. We screenshot the page and pick the section worth showing.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" disabled={busy}>
            <X size={18} />
          </button>
        </header>
        <div className="modal-body new-ref-fields">
          <label className="is-wide">
            Link
            <input
              className="field"
              type="text"
              inputMode="url"
              placeholder="https://example.com/about"
              value={form.url}
              onChange={(e) => set({ url: e.target.value })}
              autoFocus
              required
            />
          </label>
          <label>
            Site type
            <OptionInput kind="siteType" placeholder="Corporate" value={form.siteType} onChange={(v) => set({ siteType: v })} />
          </label>
          <label>
            Industry
            <OptionInput kind="industry" placeholder="Real estate" value={form.industry} onChange={(v) => set({ industry: v })} />
          </label>
          <label>
            <span>
              Section <em>optional</em>
            </span>
            <OptionInput kind="section" placeholder="AI picks one" value={form.section} onChange={(v) => set({ section: v })} />
          </label>
          <label>
            <span>
              Site name <em>optional</em>
            </span>
            <input className="field" placeholder="From the page title" value={form.siteName} onChange={(e) => set({ siteName: e.target.value })} />
          </label>
          <div className="is-wide">
            <span id="new-ref-service">Service</span>
            <div className="seg new-ref-service" role="radiogroup" aria-labelledby="new-ref-service">
              {(Object.keys(SERVICE_LABEL) as ServiceLine[]).map((s) => (
                <button key={s} type="button" role="radio" aria-checked={form.service === s} className={form.service === s ? 'on' : undefined} onClick={() => set({ service: s })}>
                  {SERVICE_LABEL[s]}
                </button>
              ))}
            </div>
          </div>
          {error && (
            <p className="form-error is-wide" role="alert">
              <CircleAlert size={14} /> {error}
            </p>
          )}
        </div>
        <footer className="scene-code-foot">
          <button type="button" className="tool-btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="primary-btn" disabled={busy || !form.url.trim()}>
            {busy && <Loader2 size={14} className="spin" />} Add reference
          </button>
        </footer>
      </form>
    </div>
  );
}
