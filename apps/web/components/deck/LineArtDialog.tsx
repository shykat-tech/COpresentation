'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, FileUp, Loader2, Sparkles, Undo2, X } from 'lucide-react';
import { artSvg, lineArtPrompt, parseArtSvg, type CustomArt } from '@pm-deck/shared';
import { LineArt } from './LineArt';
import { api } from '@/lib/api';
import { notify } from '@/lib/dialog';

/**
 * Make or edit one of the deck's own line drawings: describe it for AI, paste / upload an SVG, or copy a ready
 * prompt for the PM's own AI. Only path data is kept (parseArtSvg), so any SVG is safe to paste.
 */
export function LineArtDialog({
  art,
  accent,
  onSave,
  onClose,
}: {
  /** The drawing being edited; unset = a new one. */
  art?: CustomArt;
  /** The slide's accent color for the preview. */
  accent: string;
  onSave: (art: CustomArt) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(art?.name ?? '');
  const [svg, setSvg] = useState(art ? artSvg(art) : '');
  const [idea, setIdea] = useState('');
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState('');
  const [beforeAi, setBeforeAi] = useState<{ svg: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  // Replays the draw-in animation when the drawing changes.
  const [run, setRun] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !building && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, building]);

  const parsed = useMemo(() => (svg.trim() ? parseArtSvg(svg, name.trim() || 'My drawing') : null), [svg, name]);
  useEffect(() => setRun((r) => r + 1), [parsed?.paths.length, svg]);

  const loadFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 400_000) {
      setError('That file is too large for a line drawing (400 KB at most).');
      return;
    }
    setError('');
    setSvg(await f.text());
    if (!name.trim()) setName(f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '));
  };

  const build = async () => {
    const prompt = idea.trim();
    if (!prompt || building) return;
    setBuilding(true);
    setError('');
    try {
      const res = await api.aiLineArt({ prompt, svg: parsed ? svg : undefined });
      setBeforeAi({ svg, name });
      setSvg(res.svg);
      if (!name.trim()) setName(res.name);
      setIdea('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'AI could not draw it');
    } finally {
      setBuilding(false);
    }
  };

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(lineArtPrompt(idea));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      notify({ title: 'Could not copy', message: 'The browser blocked the clipboard. Try again from this tab.' });
    }
  };

  const save = () => {
    if (!parsed) return;
    onSave({ ...parsed, id: art?.id ?? parsed.id, name: name.trim() || parsed.name });
  };
  const changing = !!parsed;

  return createPortal(
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && !building && onClose()}>
      <div className="modal art-dialog" role="dialog" aria-modal="true" aria-labelledby="art-dialog-title">
        <header className="modal-head">
          <div>
            <h2 id="art-dialog-title">{art ? 'Edit your drawing' : 'Make your own line art'}</h2>
            <p>
              Describe it and let AI draw it, or paste / upload an SVG. It&apos;s drawn in the slide&apos;s colors and
              saved with this deck.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body art-dialog-body">
          <div className="art-dialog-edit">
            <form
              className={'scene-ai' + (building ? ' is-busy' : '')}
              onSubmit={(e) => {
                e.preventDefault();
                void build();
              }}
            >
              <Sparkles size={15} className="scene-ai-icon" />
              <input
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                disabled={building}
                autoFocus
                placeholder={
                  building
                    ? changing
                      ? 'Changing your drawing…'
                      : 'Drawing… (about 15 seconds)'
                    : changing
                      ? 'Ask AI to change it, e.g. “add a road under the car”'
                      : 'Describe it, e.g. “secure sign-in”, “a car driving”'
                }
                aria-label={changing ? 'Ask AI to change this drawing' : 'Describe the drawing for AI'}
              />
              {beforeAi && !building && (
                <button
                  type="button"
                  className="scene-ai-undo"
                  onClick={() => {
                    setSvg(beforeAi.svg);
                    setName(beforeAi.name);
                    setBeforeAi(null);
                  }}
                  title="Back to the drawing before AI"
                >
                  <Undo2 size={13} /> Undo
                </button>
              )}
              <button type="submit" className="primary-btn" disabled={building || !idea.trim()}>
                {building ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
                {changing ? 'Change' : 'Draw'}
              </button>
            </form>
            <div className="scene-code-row">
              <input
                className="field"
                placeholder="Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-label="Drawing name"
              />
              <button type="button" className="tool-btn" onClick={() => file.current?.click()}>
                <FileUp size={14} /> Upload .svg
              </button>
              <input
                ref={file}
                type="file"
                accept=".svg,image/svg+xml"
                hidden
                onChange={(e) => {
                  void loadFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
            <textarea
              className={'field scene-code-src art-src' + (building ? ' is-building' : '')}
              readOnly={building}
              spellCheck={false}
              placeholder={'<svg viewBox="0 0 200 200" …>\n  <path d="…"/>\n  <path class="accent" d="…"/>\n</svg>'}
              value={svg}
              onChange={(e) => setSvg(e.target.value)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const f = e.dataTransfer.files?.[0];
                if (f) {
                  e.preventDefault();
                  void loadFile(f);
                }
              }}
              aria-label="Drawing as SVG"
            />
            {error && <p className="scene-code-warn">{error}</p>}
            {svg.trim() && !parsed && !building && (
              <p className="scene-code-warn">Nothing to draw in this SVG: it needs paths, lines, rectangles or circles.</p>
            )}
          </div>
          <div className="art-dialog-side">
            <div className="art-preview" style={{ '--fg': '#ecebe8', '--accent': accent } as CSSProperties}>
              {parsed ? (
                <div key={run} className="art-preview-art lvl-premium">
                  <LineArt name="globe" art={parsed} />
                </div>
              ) : (
                <span>{building ? '' : 'Preview'}</span>
              )}
              {building && (
                <div className="scene-ai-wait">
                  <Sparkles size={18} />
                  <span>{changing ? 'Changing your drawing…' : 'Drawing…'}</span>
                </div>
              )}
            </div>
            <p className="scene-code-note">
              Strokes take the slide&apos;s text color; parts with <code>class=&quot;accent&quot;</code> its accent
              color. Each part draws itself in on premium slides. Fills, text and pictures are left out.
            </p>
            <div className="scene-code-own">
              <div>
                <strong>Use your own AI</strong>
                <span>Copy a ready prompt for Claude or any agent, add what it should show, then paste the SVG here.</span>
              </div>
              <button type="button" className="tool-btn" onClick={() => void copyPrompt()}>
                {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy prompt'}
              </button>
            </div>
          </div>
        </div>
        <footer className="scene-code-foot">
          <button type="button" className="tool-btn" onClick={onClose} disabled={building}>
            Cancel
          </button>
          <button type="button" className="primary-btn" disabled={!parsed || building} onClick={save}>
            {art ? 'Save drawing' : 'Use this drawing'}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
