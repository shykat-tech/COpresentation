'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Loader2, Sparkles, Undo2, Upload, X } from 'lucide-react';
import { WIDGET_HTML_MAX, widgetPrompt, type WidgetElement, type WidgetLook } from '@pm-deck/shared';
import { widgetFaces } from '@/lib/widgetFonts';
import { api } from '@/lib/api';
import { notify } from '@/lib/dialog';
import { widgetDoc } from './Widget';

const STARTER = `<!doctype html>
<html>
<head>
<style>
  body { margin: 0; height: 100vh; display: grid; place-items: center; font-family: 'Inter Tight', sans-serif; color: #f1eeeb; }
  button { font: inherit; padding: 10px 18px; border-radius: 999px; border: 1px solid currentColor; background: none; color: inherit; cursor: pointer; }
</style>
</head>
<body>
  <button id="b">Clicked 0 times</button>
  <script>
    let n = 0;
    b.onclick = () => (b.textContent = 'Clicked ' + ++n + ' times');
  </script>
</body>
</html>`;

/**
 * Insert → Interactive, and the bar's "Edit code": one HTML document (markup, styles, script) described to Claude,
 * pasted or uploaded, previewed live as it runs on the slide (sandboxed, the deck's fonts handed over).
 * `look` = the slide's colors and fonts (for Claude and the copied prompt); `size` = the px it is laid out at.
 * `ai`: opened to describe a new one (the code starts empty).
 */
export function WidgetDialog({
  el,
  onSave,
  onClose,
  look,
  size,
  ai = false,
}: {
  el?: WidgetElement;
  onSave: (patch: Pick<WidgetElement, 'html' | 'name' | 'width'>) => void;
  onClose: () => void;
  look?: WidgetLook;
  size?: { w: number; h: number };
  ai?: boolean;
}) {
  const [html, setHtml] = useState(el?.html ?? (ai ? '' : STARTER));
  const [idea, setIdea] = useState('');
  const [building, setBuilding] = useState(false);
  const [beforeAi, setBeforeAi] = useState<{ html: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [name, setName] = useState(el?.name ?? 'Interactive');
  const [width, setWidth] = useState(el?.width ? String(el.width) : '');
  const [shown, setShown] = useState(html);
  const file = useRef<HTMLInputElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const tooBig = html.length > WIDGET_HTML_MAX;
  // The preview: laid out at the size it has on the slide, scaled to fit, on the slide's page color.
  const box = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(0);
  useLayoutEffect(() => {
    const node = box.current;
    if (!node) return;
    const ro = new ResizeObserver(() => setBoxW(node.clientWidth));
    ro.observe(node);
    setBoxW(node.clientWidth);
    return () => ro.disconnect();
  }, []);
  const lay = (() => {
    const w = Math.round(Number(width)) >= 200 ? Math.round(Number(width)) : (size?.w ?? 0);
    if (!w || !size || !boxW) return null;
    const h = Math.round((w * size.h) / size.w);
    const k = boxW / w;
    return { k, style: { width: w, height: h, transform: `scale(${k})`, transformOrigin: '0 0', inset: 'auto', left: 0, top: 0 } as CSSProperties, ratio: `${w} / ${h}` };
  })();

  // The preview follows the code after a short pause (a reload per keystroke would flicker).
  useEffect(() => {
    const t = setTimeout(() => setShown(html), 600);
    return () => clearTimeout(t);
  }, [html]);
  const doc = useMemo(() => widgetDoc(shown), [shown]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const upload = async (f: File | undefined) => {
    if (!f) return;
    setHtml(await f.text());
    if (!el?.name || name === 'Interactive') setName(f.name.replace(/\.html?$/i, '').replace(/[-_]+/g, ' '));
  };
  const changing = !!html.trim();
  const build = async () => {
    const prompt = idea.trim();
    if (!prompt || building) return;
    setBuilding(true);
    try {
      const res = await api.aiWidget({ prompt, html: changing ? html : undefined, look, size });
      setBeforeAi({ html, name });
      setHtml(res.html);
      setShown(res.html);
      if (!changing || name === 'Interactive') setName(res.name);
      setIdea('');
    } catch (err) {
      void notify({ title: 'Claude could not make it', message: (err as Error).message });
    } finally {
      setBuilding(false);
    }
  };
  const undoAi = () => {
    if (!beforeAi) return;
    setHtml(beforeAi.html);
    setShown(beforeAi.html);
    setName(beforeAi.name);
    setBeforeAi(null);
  };
  const copyPrompt = async () => {
    if (!look) return;
    try {
      await navigator.clipboard.writeText(widgetPrompt(look, idea, size));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      void notify({ title: 'Could not copy', message: 'The browser blocked the clipboard. Try again from this tab.' });
    }
  };

  const save = () => {
    const w = Math.round(Number(width));
    onSave({ html, name: name.trim().slice(0, 60) || 'Interactive', width: w >= 200 && w <= 4000 ? w : undefined });
    onClose();
  };

  return createPortal(
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal scene-code widget-code" role="dialog" aria-modal="true" aria-labelledby="widget-code-title">
        <header className="modal-head">
          <div>
            <h2 id="widget-code-title">{el ? 'Edit interactive HTML' : 'Add interactive HTML'}</h2>
            <p>
              Describe it for Claude to build, or paste / upload one HTML page (markup, styles and script in one). It runs
              on the slide: clicks work when presenting and in the client’s file. It runs sandboxed, can’t reach the deck
              or the app, and uses the deck’s fonts (no font links needed).
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body scene-code-body">
          <div className="scene-code-edit">
            <div className="scene-code-row">
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name" placeholder="Name" />
              <input
                className="field widget-width"
                value={width}
                onChange={(e) => setWidth(e.target.value.replace(/[^\d]/g, ''))}
                aria-label="Laid out at (px wide)"
                placeholder="Width px"
                title="The width it is laid out at, then scaled to its box. Empty = its box's width on a 1280 px slide."
              />
              <button type="button" className="tool-btn" onClick={() => file.current?.click()}>
                <Upload size={14} /> Upload .html
              </button>
              <input
                ref={file}
                type="file"
                accept=".html,.htm,text/html"
                hidden
                onChange={(e) => {
                  void upload(e.target.files?.[0]);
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
                autoFocus={ai}
                placeholder={
                  building
                    ? changing
                      ? 'Changing it… (about 30 seconds)'
                      : 'Building it… (about 30 seconds)'
                    : changing
                      ? 'Ask Claude to change it, e.g. “add a monthly / yearly switch”'
                      : 'Describe it, e.g. “a savings calculator with a slider for monthly orders”'
                }
                aria-label={changing ? 'Ask Claude to change it' : 'Describe the interactive element for Claude to build'}
              />
              {beforeAi && !building && (
                <button type="button" className="scene-ai-undo" onClick={undoAi} title="Back to the code before Claude">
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
              value={html}
              readOnly={building}
              onChange={(e) => setHtml(e.target.value)}
              spellCheck={false}
              placeholder="…or paste one HTML page here"
              aria-label="HTML"
            />
            {tooBig && (
              <p className="scene-code-warn">
                That’s {Math.round(html.length / 1024)} KB; the most a slide takes is {WIDGET_HTML_MAX / 1024} KB. Move
                pictures out of the code, or shorten it.
              </p>
            )}
          </div>
          <div className="scene-code-side">
            <div
              className="scene-code-preview widget-preview"
              ref={box}
              style={{ ...(look ? { background: look.bg } : {}), ...(lay ? { aspectRatio: lay.ratio } : {}) }}
            >
              <iframe
                ref={frame}
                style={lay?.style}
                title="Preview"
                sandbox="allow-scripts"
                srcDoc={doc}
                onLoad={() =>
                  void widgetFaces(shown).then(
                    (faces) => faces.length && frame.current?.contentWindow?.postMessage({ type: 'co-fonts', faces }, '*'),
                  )
                }
              />
            </div>
            <p className="scene-code-note">Live preview. On the slide it is scaled to the box you give it.</p>
            {look && (
              <div className="scene-code-own">
                <div>
                  <strong>Use your own AI</strong>
                  <span>Copy a ready prompt (with this slide’s colors and fonts) for Claude or any agent, then paste the HTML it writes here.</span>
                </div>
                <button type="button" className="tool-btn" onClick={() => void copyPrompt()}>
                  {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy prompt'}
                </button>
              </div>
            )}
          </div>
        </div>
        <footer className="scene-code-foot">
          <button type="button" className="tool-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="primary-btn" disabled={!html.trim() || tooBig || building} onClick={save}>
            {el ? 'Save' : 'Add to slide'}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
