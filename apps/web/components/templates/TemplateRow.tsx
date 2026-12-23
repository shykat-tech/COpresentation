'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookmarkPlus, LayoutTemplate, Loader2, Sparkles, X } from 'lucide-react';
import { applyTemplate, applyTemplateDesign, describeLook, normalizeDeck, type Deck, type TemplateSummary } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { notify } from '@/lib/dialog';
import { useTemplates } from '@/lib/templates';
import { JobSteps } from '@/components/builder/parts';
import { useJob } from '@/components/builder/useJob';
import { TemplatePicker } from './TemplatePreview';

type DeckChange = (change: (d: Deck) => Deck) => void;

/**
 * Look tab → Template: which template the deck's design comes from, "Switch template…" (a version is kept first;
 * words and pictures stay) and "Save as template" (this deck's design as a new template of your own).
 */
export function TemplateRow({
  deck,
  onDeck,
  beforeChange,
}: {
  deck: Deck;
  onDeck: DeckChange;
  /** Saves pending edits before the deck is read or a version is kept. */
  beforeChange?: () => Promise<void>;
}) {
  const { templates } = useTemplates();
  const [switching, setSwitching] = useState(false);
  const [restyling, setRestyling] = useState(false);
  const [saving, setSaving] = useState(false);
  const current = templates?.find((t) => t.id === deck.templateId);
  const name = deck.templateId ? (current?.title ?? (templates ? 'A deleted template' : '…')) : 'COdesign (from the start)';

  const saveAsTemplate = async () => {
    setSaving(true);
    try {
      await beforeChange?.();
      const tpl = await api.createTemplate({ from: deck.id, title: `${deck.client.name || deck.title} design` });
      void notify({
        tone: 'info',
        title: `Saved as the template “${tpl.title}”`,
        message: 'It is one of your drafts under Templates: rename it, describe it and keep refining it there.',
      });
    } catch (err) {
      void notify({ title: 'The template was not saved', message: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="prow tpl-row" data-setting="template">
      <div className="prow-label" title="The design of each slide type comes from a template. Switching keeps the words and pictures.">
        Template
        <small>{deck.template ? 'Take another template’s design for this one.' : 'Where this deck’s design comes from.'}</small>
      </div>
      {!deck.template && (
        <div className="tpl-row-now">
          <LayoutTemplate size={15} />
          <b>{name}</b>
        </div>
      )}
      <div className="tpl-row-acts">
        <button type="button" className="tool-btn" onClick={() => setSwitching(true)}>
          Switch template…
        </button>
        <button type="button" className="tool-btn" onClick={() => setRestyling(true)} title="Describe a new look: Claude changes fonts, pages, backgrounds, cards and motion">
          <Sparkles size={14} /> Restyle with AI…
        </button>
        {!deck.template && (
          <button type="button" className="tool-btn" onClick={() => void saveAsTemplate()} disabled={saving} title="This deck’s design as a new template of your own">
            {saving ? <Loader2 size={14} className="spin" /> : <BookmarkPlus size={14} />} Save as template
          </button>
        )}
      </div>
      {switching &&
        // On the page itself: the drawer it is opened from would hold a fixed dialog inside it.
        createPortal(
          <SwitchTemplateDialog deck={deck} onDeck={onDeck} beforeChange={beforeChange} onClose={() => setSwitching(false)} />,
          document.body,
        )}
      {restyling &&
        createPortal(<RestyleDialog deck={deck} onDeck={onDeck} beforeChange={beforeChange} onClose={() => setRestyling(false)} />, document.body)}
    </div>
  );
}

function SwitchTemplateDialog({
  deck,
  onDeck,
  beforeChange,
  onClose,
}: {
  deck: Deck;
  onDeck: DeckChange;
  beforeChange?: () => Promise<void>;
  onClose: () => void;
}) {
  const [pick, setPick] = useState<TemplateSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [wishes, setWishes] = useState('');
  const [jobId, setJobId] = useState<string | null>(null);
  const { job, error: pollError } = useJob(jobId);
  const running = busy || (jobId !== null && job?.status !== 'failed' && !pollError);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !running && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, running]);

  // Finished pages have no look to lend: the deck is written into them (and out of them again).
  const ownPages = deck.slides.some((s) => s.fixed);
  const write = !deck.template && !!pick && (!!pick.pages || ownPages);
  const lookToo = write && !deck.slides.every((s) => s.fixed);

  // Written: take what the job saved. The callbacks change every render, the effect must not restart with them.
  const cb = useRef({ onDeck, onClose });
  cb.current = { onDeck, onClose };
  useEffect(() => {
    if (job?.status !== 'done') return;
    let gone = false;
    api
      .getDeck(deck.id)
      .then((d) => {
        if (gone) return;
        const next = normalizeDeck(d);
        cb.current.onDeck(() => next);
        const failed = job.steps.filter((s) => s.status === 'failed').length;
        if (failed)
          void notify({
            tone: 'info',
            title: 'Written, with gaps',
            message: `${failed} slide${failed > 1 ? 's' : ''} could not be written and ${failed > 1 ? 'are' : 'is'} hidden. The deck as it was is in Version history.`,
          });
        cb.current.onClose();
      })
      .catch((err: Error) => !gone && void notify({ title: 'The new deck could not be loaded', message: err.message }));
    return () => {
      gone = true;
    };
  }, [job, deck.id]);

  const applyLook = async () => {
    if (!pick) return;
    setBusy(true);
    try {
      await beforeChange?.();
      const tpl = await api.getTemplate(pick.id);
      // Keep the deck as it is now, so the switch can be undone from Version history.
      await api.saveVersion(deck.id, `Before switching to “${tpl.title}”`.slice(0, 80));
      onDeck((d) => applyTemplate(d, tpl));
      onClose();
    } catch (err) {
      void notify({ title: 'The template was not applied', message: (err as Error).message });
      setBusy(false);
    }
  };
  const writeIn = async () => {
    if (!pick) return;
    setBusy(true);
    try {
      await beforeChange?.();
      const j = await api.regenerate(deck.id, { rewrite: true, templateId: pick.id, instructions: wishes.trim() || undefined });
      setJobId(j.id);
    } catch (err) {
      void notify({ title: 'The deck was not changed', message: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && !running && onClose()}>
      <div className="modal new-template" role="dialog" aria-modal="true" aria-labelledby="switch-tpl-title">
        <header className="modal-head">
          <div>
            <h2 id="switch-tpl-title">Switch template</h2>
            <p>
              {write
                ? `Claude writes this deck’s pitch into the slides of “${pick?.title}”: the design stays exactly as in the template. Prices stay blank for you. The deck as it is now is kept in Version history.`
                : 'Every slide takes the design of its type in the template: page, layout, positions, text styles, cards and fonts. Words, pictures and brand colors stay. The deck as it is now is kept in Version history.'}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" disabled={running}>
            <X size={18} />
          </button>
        </header>
        <div className="modal-body">
          {jobId ? (
            <>
              {job && <JobSteps job={job} />}
              {(pollError || job?.status === 'failed') && (
                <p className="form-error" role="alert">
                  {pollError ?? job?.error}
                </p>
              )}
            </>
          ) : (
            <>
              <TemplatePicker value={pick?.id} exclude={deck.template ? deck.id : undefined} onChange={(_id, t) => setPick(t)} />
              {write && (
                <label className="regen-row">
                  <span className="field-label">Anything to change on the way? (optional)</span>
                  <textarea
                    className="field"
                    rows={2}
                    maxLength={2000}
                    value={wishes}
                    onChange={(e) => setWishes(e.target.value)}
                    placeholder="e.g. Shorter. Focus on the mobile app."
                    disabled={busy}
                  />
                </label>
              )}
            </>
          )}
        </div>
        <footer className="scene-code-foot">
          <button type="button" className="tool-btn" onClick={onClose} disabled={running}>
            {job?.status === 'failed' || pollError ? 'Close' : 'Cancel'}
          </button>
          {!jobId && lookToo && (
            <button type="button" className="tool-btn" onClick={applyLook} disabled={busy} title="Fonts, colors and page look on the slides as they are">
              Only its look
            </button>
          )}
          {!jobId && (
            <button type="button" className="save-btn" onClick={write ? writeIn : applyLook} disabled={busy || !pick}>
              {busy && <Loader2 size={14} className="spin" />} {!pick ? 'Pick a template' : write ? `Write it in “${pick.title}”` : `Use “${pick.title}”`}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

const RESTYLE_IDEAS = ['Lighter and calmer', 'Darker, more premium, slow backgrounds', 'Editorial: serif headings, white pages, no motion', 'Bolder headings in capitals'];

/** Restyle with AI: Claude changes the look (a version is kept first); words, pictures and brand colors stay. */
function RestyleDialog({
  deck,
  onDeck,
  beforeChange,
  onClose,
}: {
  deck: Deck;
  onDeck: DeckChange;
  beforeChange?: () => Promise<void>;
  onClose: () => void;
}) {
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const apply = async () => {
    setBusy(true);
    setError(null);
    try {
      await beforeChange?.();
      const design = await api.templateDesign({ prompt: prompt.trim(), current: describeLook(deck) });
      await api.saveVersion(deck.id, 'Before restyling with AI');
      onDeck((d) => applyTemplateDesign(d, design));
      void notify({
        tone: 'info',
        title: `Restyled: ${design.name}`,
        message: `${design.description || 'A new look.'} The deck as it was is in Version history.`,
      });
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal new-template" role="dialog" aria-modal="true" aria-labelledby="restyle-title">
        <header className="modal-head">
          <div>
            <h2 id="restyle-title">Restyle with AI</h2>
            <p>
              Describe the look. Claude changes fonts, page colors, backgrounds, cards, headings and motion for every slide
              type. Words, pictures and brand colors stay; the deck as it is now is kept in Version history.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" disabled={busy}>
            <X size={18} />
          </button>
        </header>
        <div className="modal-body new-tpl-ai">
          <textarea
            className="field"
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. warmer, cream pages, a serif for headings, no moving backgrounds"
            autoFocus
            disabled={busy}
          />
          <div className="new-tpl-ideas">
            {RESTYLE_IDEAS.map((idea) => (
              <button key={idea} type="button" className="chip-btn" onClick={() => setPrompt(idea)} disabled={busy}>
                {idea}
              </button>
            ))}
          </div>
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
          <button type="button" className="save-btn" onClick={apply} disabled={busy || !prompt.trim()}>
            {busy && <Loader2 size={14} className="spin" />} {busy ? 'Designing…' : 'Restyle'}
          </button>
        </footer>
      </div>
    </div>
  );
}
