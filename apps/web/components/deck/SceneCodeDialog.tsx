'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, FileUp, Loader2, Sparkles, Undo2, X } from 'lucide-react';
import { CUSTOM_SCENE_MAX, type CustomScene, type Deck, type Slide } from '@pm-deck/shared';
import { CustomBackdrop, SCENE_API_DOC, scenePrompt } from './CustomBackdrop';
import { slideTheme } from './theme';
import { api } from '@/lib/api';
import { notify } from '@/lib/dialog';

/** Add or edit one of the deck's own HTML background scenes, with a live preview in the slide's colors. */
export function SceneCodeDialog({
  deck,
  slide,
  scene,
  onSave,
  onClose,
}: {
  deck: Deck;
  slide: Slide;
  /** The scene being edited; unset = a new one. */
  scene?: CustomScene;
  onSave: (scene: CustomScene) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(scene?.name ?? '');
  const [html, setHtml] = useState(scene?.html ?? '');
  const [preview, setPreview] = useState(scene?.html ?? '');
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);
  // Ask AI: a description in, a scene out (or the current code changed).
  const [idea, setIdea] = useState('');
  const [building, setBuilding] = useState(false);
  /** The code before the last AI answer, for "Undo". */
  const [beforeAi, setBeforeAi] = useState<{ html: string; name: string } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !building && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, building]);

  // The preview reloads a moment after typing stops (each reload restarts the scene).
  useEffect(() => {
    const t = setTimeout(() => setPreview(html), 700);
    return () => clearTimeout(t);
  }, [html]);

  const tooBig = html.length > CUSTOM_SCENE_MAX;
  // Files from the internet work in the app but aren't in the offline client download.
  const remote = /(?:src|href)\s*=\s*["']?(?:https?:)?\/\/|import\s*(?:[^'"]*from\s*)?["'](?:https?:)?\/\//i.test(html);

  const loadFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > CUSTOM_SCENE_MAX) {
      setError(`That file is ${Math.round(f.size / 1024)} KB; the limit is ${CUSTOM_SCENE_MAX / 1024} KB.`);
      return;
    }
    setError('');
    const text = await f.text();
    setHtml(text);
    setPreview(text);
    if (!name.trim()) setName(f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '));
  };

  const save = () => {
    if (!html.trim() || tooBig) return;
    onSave({
      id: scene?.id ?? `scene-${Math.random().toString(36).slice(2, 8)}`,
      name: name.trim() || 'My scene',
      html,
    });
  };

  const t = slideTheme(deck, slide).scene;

  const build = async () => {
    const prompt = idea.trim();
    if (!prompt || building) return;
    setBuilding(true);
    setError('');
    try {
      const res = await api.aiScene({
        prompt,
        html: html.trim() ? html : undefined,
        colors: { colorA: t.colorA, colorB: t.colorB, background: t.background },
      });
      setBeforeAi({ html, name });
      setHtml(res.html);
      setPreview(res.html);
      // A new scene takes the AI's name; a changed one keeps whatever it's called.
      if (!name.trim()) setName(res.name);
      setIdea('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'AI could not build the scene');
    } finally {
      setBuilding(false);
    }
  };
  const undoAi = () => {
    if (!beforeAi) return;
    setHtml(beforeAi.html);
    setPreview(beforeAi.html);
    setName(beforeAi.name);
    setBeforeAi(null);
  };
  const changing = !!html.trim();

  // A ready prompt for the PM's own AI (with what's typed in the Ask AI box, if anything).
  const [copied, setCopied] = useState(false);
  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(
        scenePrompt({ colorA: t.colorA, colorB: t.colorB, background: t.background }, idea),
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      notify({ title: 'Could not copy', message: 'The browser blocked the clipboard. Try again from this tab.' });
    }
  };

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && !building && onClose()}>
      <div className="modal scene-code" role="dialog" aria-modal="true" aria-labelledby="scene-code-title">
        <header className="modal-head">
          <div>
            <h2 id="scene-code-title">{scene ? 'Edit your scene' : 'Add your own scene'}</h2>
            <p>
              Describe it and let AI build it, or paste HTML / upload an .html file (such as a canvas with a WebGL
              shader). It runs in a sealed frame behind the slide and is saved with this deck.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body scene-code-body">
          <div className="scene-code-edit">
            <div className="scene-code-row">
              <input
                className="field"
                placeholder="Scene name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-label="Scene name"
              />
              <button type="button" className="tool-btn" onClick={() => file.current?.click()}>
                <FileUp size={14} /> Upload .html
              </button>
              <input
                ref={file}
                type="file"
                accept=".html,.htm,text/html"
                hidden
                onChange={(e) => {
                  void loadFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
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
                placeholder={
                  building
                    ? changing
                      ? 'Changing your scene…'
                      : 'Building your scene… (about 20 seconds)'
                    : changing
                      ? 'Ask AI to change it, e.g. “slower, more gold, softer glow”'
                      : 'Describe a background, e.g. “slow liquid gold silk waves”'
                }
                aria-label={changing ? 'Ask AI to change this scene' : 'Describe the background for AI to build'}
              />
              {beforeAi && !building && (
                <button type="button" className="scene-ai-undo" onClick={undoAi} title="Back to the code before AI">
                  <Undo2 size={13} /> Undo
                </button>
              )}
              <button type="submit" className="primary-btn" disabled={building || !idea.trim()}>
                {building ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
                {changing ? 'Change' : 'Build'}
              </button>
            </form>
            <textarea
              className={'field scene-code-src' + (building ? ' is-building' : '')}
              readOnly={building}
              spellCheck={false}
              placeholder={SCENE_API_DOC}
              value={html}
              onChange={(e) => setHtml(e.target.value)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const f = e.dataTransfer.files?.[0];
                if (f) {
                  e.preventDefault();
                  void loadFile(f);
                }
              }}
              aria-label="Scene HTML"
            />
            {error && <p className="scene-code-warn">{error}</p>}
            {tooBig && (
              <p className="scene-code-warn">
                {Math.round(html.length / 1024)} KB: the limit is {CUSTOM_SCENE_MAX / 1024} KB.
              </p>
            )}
            {remote && (
              <p className="scene-code-note">
                This loads files from the internet. They work in the app but not in the offline client download, so
                paste libraries inline if the client will present it themselves.
              </p>
            )}
          </div>
          <div className="scene-code-side">
            <div className="scene-code-preview" style={{ background: t.background }}>
              {preview.trim() ? (
                <CustomBackdrop
                  preset="custom"
                  html={preview}
                  colorA={t.colorA}
                  colorB={t.colorB}
                  background={t.background}
                  intensity={t.intensity}
                  noise={t.noise}
                  speed={t.speed}
                  grain={t.grain}
                  mouse={t.mouse}
                />
              ) : (
                <span>{building ? '' : 'Preview'}</span>
              )}
              {building && (
                <div className="scene-ai-wait">
                  <Sparkles size={18} />
                  <span>{changing ? 'Changing your scene…' : 'Building your scene…'}</span>
                </div>
              )}
            </div>
            <p className="scene-code-note">
              Your code can read this slide&apos;s colors and sliders from <code>window.scene</code> (colorA, colorB,
              background, intensity, noise, speed, grain, mouse, pointer). A <code>scene</code> event fires when they
              change, and the CSS variables <code>--scene-a</code>, <code>--scene-b</code>, <code>--scene-bg</code> follow
              them. It can&apos;t reach the app or anyone&apos;s sign-in.
            </p>
            <div className="scene-code-own">
              <div>
                <strong>Use your own AI</strong>
                <span>
                  Copy a ready prompt for Claude, ChatGPT or any agent, add what you want, then paste the HTML it
                  writes here.
                </span>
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
          <button type="button" className="primary-btn" disabled={!html.trim() || tooBig || building} onClick={save}>
            {scene ? 'Save scene' : 'Add scene'}
          </button>
        </footer>
      </div>
    </div>
  );
}
