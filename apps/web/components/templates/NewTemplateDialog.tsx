'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Sparkles, X } from 'lucide-react';
import { api } from '@/lib/api';
import { TemplatePicker } from './TemplatePreview';

const IDEAS = [
  'Calm and premium: deep navy pages, warm off-white, a serif for headings, slow silk backgrounds',
  'Bold startup: black pages, huge uppercase headings, electric lime accents, quick push transitions',
  'Editorial and light: white pages, thin serif headings, hairline cards, no motion',
];

/**
 * New template: a copy of a template (a name, a line on the look), or one Claude designs from a description
 * (`ai`: fonts, page colors, layers, scenes, cards… put on a copy of the template picked). It opens in the editor,
 * where its slides (one or more per type) are styled like any deck.
 */
export function NewTemplateDialog({ from: initialFrom, ai: initialAi = false, onClose }: { from?: string; ai?: boolean; onClose: () => void }) {
  const router = useRouter();
  const [ai, setAi] = useState(initialAi);
  const [prompt, setPrompt] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [from, setFrom] = useState<string | undefined>(initialFrom);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const tpl = ai
        ? await api.aiTemplate({ prompt: prompt.trim(), from, title: title.trim() || undefined })
        : await api.createTemplate({ from, title: title.trim(), description: description.trim() });
      router.push(`/decks/${tpl.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal new-template" role="dialog" aria-modal="true" aria-labelledby="new-tpl-title">
        <header className="modal-head">
          <div>
            <h2 id="new-tpl-title">New template</h2>
            <p>
              {ai
                ? 'Describe the look: Claude picks the fonts, page colors, backgrounds, cards and motion, on the slides of the template you pick.'
                : 'It starts as a copy of the template you pick, then opens in the editor.'}{' '}
              Only you and admins can change it.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" disabled={busy}>
            <X size={18} />
          </button>
        </header>
        <div className="modal-body">
          <div className="seg new-tpl-mode" role="radiogroup" aria-label="How to make it">
            <button type="button" role="radio" aria-checked={!ai} className={ai ? '' : 'on'} onClick={() => setAi(false)} disabled={busy}>
              Copy a template
            </button>
            <button type="button" role="radio" aria-checked={ai} className={ai ? 'on' : ''} onClick={() => setAi(true)} disabled={busy}>
              <Sparkles size={13} /> Describe it
            </button>
          </div>
          {ai && (
            <div className="new-tpl-ai">
              <label>
                <span className="field-label">The look</span>
                <textarea
                  className="field"
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Colors, mood, type, how much motion, a brand or style to follow…"
                  autoFocus
                  disabled={busy}
                />
              </label>
              <div className="new-tpl-ideas">
                {IDEAS.map((idea) => (
                  <button key={idea} type="button" className="chip-btn" onClick={() => setPrompt(idea)} disabled={busy}>
                    {idea}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="new-tpl-fields">
            <label>
              <span className="field-label">Name{ai ? ' (optional)' : ''}</span>
              <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={ai ? 'Claude names it if empty' : 'Quiet line'} autoFocus={!ai} />
            </label>
            {!ai && (
              <label>
                <span className="field-label">The look, in a line</span>
                <input
                  className="field"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Black and white, wide headings, thin line drawings"
                />
              </label>
            )}
          </div>
          <span className="field-label">{ai ? 'Slides from' : 'Start from'}</span>
          <TemplatePicker value={from} onChange={(id) => setFrom(id)} />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </div>
        <footer className="scene-code-foot">
          <button type="button" className="tool-btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="save-btn" onClick={create} disabled={busy || !from || (ai ? !prompt.trim() : !title.trim())}>
            {busy && <Loader2 size={14} className="spin" />} {ai ? (busy ? 'Designing…' : 'Design and edit') : 'Create and edit'}
          </button>
        </footer>
      </div>
    </div>
  );
}
