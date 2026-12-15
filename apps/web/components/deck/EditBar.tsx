'use client';

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  BringToFront,
  Check,
  Crop,
  CaseUpper,
  Highlighter,
  ImageUp,
  Italic,
  Loader2,
  Minus,
  MousePointerClick,
  Move,
  Plus,
  Redo2,
  RemoveFormatting,
  RotateCcw,
  RotateCw,
  SendToBack,
  Sparkles,
  Strikethrough,
  Trash2,
  Underline,
  Undo2,
} from 'lucide-react';
import {
  ICON_NAMES,
  withBox,
  type ElementBox,
  LINEART_NAMES,
  type DeckElement,
  type IconName,
  type LineArtName,
  type MockupFrame,
  type TextElement,
  type TextStyle,
} from '@pm-deck/shared';
import { cls } from './elements';
import { DEFAULT_CROP, MAX_ZOOM, cleanCrop } from './CropOverlay';
import { api } from '@/lib/api';

/** Font, size, weight, color, case, alignment and gradient for one text element. */
function TextControls({ el, onChange }: { el: TextElement; onChange: (el: DeckElement) => void }) {
  const st = el.style ?? {};
  const set = (patch: Partial<TextStyle>) => {
    const next: TextStyle = { ...st, ...patch };
    (Object.keys(next) as (keyof TextStyle)[]).forEach((k) => next[k] === undefined && delete next[k]);
    onChange({ ...el, style: Object.keys(next).length ? next : undefined });
  };
  const scale = st.scale ?? 1;
  const step = (d: number) =>
    set({
      scale: Math.round(Math.min(3, Math.max(0.4, scale + d)) * 100) / 100,
    });
  return (
    <div className="editbar-controls text-controls">
      <select
        className="field"
        value={st.font ?? ''}
        onChange={(e) => set({ font: (e.target.value || undefined) as TextStyle['font'] })}
        aria-label="Font"
        title="Font"
      >
        <option value="">Font: auto</option>
        <option value="display">Poppins</option>
        <option value="body">Inter Tight</option>
      </select>
      <div className="stepper" title="Font size">
        <button type="button" onClick={() => step(-0.1)} aria-label="Smaller">
          <Minus size={13} />
        </button>
        <span>{Math.round(scale * 100)}%</span>
        <button type="button" onClick={() => step(0.1)} aria-label="Bigger">
          <Plus size={13} />
        </button>
      </div>
      <select
        className="field"
        value={st.weight ?? ''}
        onChange={(e) => set({ weight: e.target.value ? Number(e.target.value) : undefined })}
        aria-label="Weight"
        title="Weight"
      >
        <option value="">Weight</option>
        <option value="200">Thin</option>
        <option value="300">Light</option>
        <option value="400">Regular</option>
        <option value="500">Medium</option>
        <option value="600">Semibold</option>
        <option value="700">Bold</option>
      </select>
      <label className={cls('swatch', st.color && 'on')} title="Text color">
        <input type="color" value={st.color ?? '#ffffff'} onChange={(e) => set({ color: e.target.value })} />
        <span
          style={{
            background: st.color ?? 'conic-gradient(#f43f5e,#f59e0b,#22c55e,#3b82f6,#a855f7,#f43f5e)',
          }}
        />
      </label>
      <button
        type="button"
        className={cls('tog', st.italic && 'on')}
        onClick={() => set({ italic: st.italic ? undefined : true })}
        title="Italic"
        aria-pressed={!!st.italic}
      >
        <Italic size={14} />
      </button>
      <button
        type="button"
        className={cls('tog', st.upper !== undefined && 'on')}
        onClick={() =>
          set({
            upper: st.upper === undefined ? true : st.upper ? false : undefined,
          })
        }
        title={st.upper === undefined ? 'Case: auto' : st.upper ? 'Case: UPPERCASE' : 'Case: as typed'}
      >
        <CaseUpper size={15} />
      </button>
      {(['left', 'center', 'right'] as const).map((a) => {
        const Icon = a === 'left' ? AlignLeft : a === 'center' ? AlignCenter : AlignRight;
        return (
          <button
            key={a}
            type="button"
            className={cls('tog', st.align === a && 'on')}
            onClick={() => set({ align: st.align === a ? undefined : a })}
            title={`Align ${a}`}
          >
            <Icon size={14} />
          </button>
        );
      })}
      <select
        className="field"
        value={st.gradient === undefined ? '' : st.gradient ? 'on' : 'off'}
        onChange={(e) =>
          set({
            gradient: e.target.value === '' ? undefined : e.target.value === 'on',
          })
        }
        aria-label="Gradient"
        title="Gradient text"
      >
        <option value="">Gradient: auto</option>
        <option value="on">Gradient on</option>
        <option value="off">Solid color</option>
      </select>
      {el.style && (
        <button
          type="button"
          className="tog"
          onClick={() => onChange({ ...el, style: undefined })}
          title="Reset text style"
        >
          <RotateCcw size={14} />
        </button>
      )}
    </div>
  );
}

const hexToRgba = (hex: string, a: number) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h.slice(0, 6), 16);
  return Number.isFinite(n)
    ? `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
    : `rgba(250, 204, 21, ${a})`;
};

const TEXT_COLORS = ['#ffffff', '#111111', '#f43f5e', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7'];
const HIGHLIGHTS = ['rgba(250, 204, 21, 0.45)', 'rgba(244, 63, 94, 0.35)', 'rgba(34, 197, 94, 0.35)'];

/**
 * Formatting for the selected words while typing (bold one word, highlight a phrase…).
 * Buttons act on mousedown-prevented clicks so the text keeps its selection and focus.
 */
function RichControls({ brand }: { brand: string }) {
  const run = (cmd: string, value?: string) => {
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand(cmd, false, value);
  };
  const keep = { onMouseDown: (e: React.MouseEvent) => e.preventDefault() };
  const Btn = ({ cmd, title, children }: { cmd: string; title: string; children: React.ReactNode }) => (
    <button type="button" className="tog" title={title} aria-label={title} {...keep} onClick={() => run(cmd)}>
      {children}
    </button>
  );
  return (
    <div className="editbar-controls rich-controls">
      <span className="rich-hint">Selected text</span>
      <Btn cmd="bold" title="Bold (Ctrl+B)">
        <Bold size={14} />
      </Btn>
      <Btn cmd="italic" title="Italic (Ctrl+I)">
        <Italic size={14} />
      </Btn>
      <Btn cmd="underline" title="Underline (Ctrl+U)">
        <Underline size={14} />
      </Btn>
      <Btn cmd="strikeThrough" title="Strikethrough">
        <Strikethrough size={14} />
      </Btn>
      <span className="rich-sep" />
      {[brand, ...TEXT_COLORS].map((c, i) => (
        <button
          key={`c${i}`}
          type="button"
          className="dot"
          style={{ background: c }}
          title={i === 0 ? 'Text color: brand' : `Text color ${c}`}
          {...keep}
          onClick={() => run('foreColor', c)}
        />
      ))}
      <span className="rich-sep" />
      <Highlighter size={14} className="rich-icon" aria-hidden />
      {[hexToRgba(brand, 0.35), ...HIGHLIGHTS].map((c, i) => (
        <button
          key={`h${i}`}
          type="button"
          className="dot hl"
          style={{ background: c }}
          title={i === 0 ? 'Highlight: brand' : 'Highlight'}
          {...keep}
          onClick={() => run('hiliteColor', c)}
        />
      ))}
      <button
        type="button"
        className="tog"
        title="Remove highlight"
        aria-label="Remove highlight"
        {...keep}
        onClick={() => run('hiliteColor', 'transparent')}
      >
        <Highlighter size={14} style={{ opacity: 0.4 }} />
      </button>
      <Btn cmd="removeFormat" title="Clear formatting">
        <RemoveFormatting size={14} />
      </Btn>
    </div>
  );
}

/** Layer order, rotation, opacity and reset for the element's free placement. */
function BoxControls({ el, onChange }: { el: DeckElement; onChange: (el: DeckElement) => void }) {
  const b: ElementBox = el.box ?? {};
  const set = (patch: Partial<ElementBox>) => onChange(withBox(el, { ...b, ...patch }));
  const z = b.z ?? 0;
  const rot = Math.round(b.rotate ?? 0);
  const opacity = Math.round((b.opacity ?? 1) * 100);
  const ref = useRef<HTMLDetailsElement>(null);
  // Close the panel on a click elsewhere.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);
  return (
    <details className="box-pop" ref={ref}>
      <summary className={cls('tool-btn', el.box && 'on')} title="Layer, rotation, opacity">
        <Move size={14} /> Position
      </summary>
      <div className="box-controls">
        <button type="button" className="tog" onClick={() => set({ z: Math.min(20, z + 1) })} title="Bring forward">
          <BringToFront size={14} />
        </button>
        <button
          type="button"
          className="tog"
          onClick={() => set({ z: Math.max(0, z - 1) })}
          disabled={z <= 0}
          title="Send backward"
        >
          <SendToBack size={14} />
        </button>
        <label className="num-field" title="Rotation (degrees)">
          <RotateCw size={13} />
          <input
            type="number"
            step={1}
            min={-180}
            max={180}
            value={rot}
            onChange={(e) => set({ rotate: Number(e.target.value) || 0 })}
            aria-label="Rotation"
          />
        </label>
        <label className="num-field range" title={`Opacity ${opacity}%`}>
          <span>{opacity}%</span>
          <input
            type="range"
            className="ui-range"
            style={{ '--f': (opacity - 5) / 95 } as CSSProperties}
            min={5}
            max={100}
            step={5}
            value={opacity}
            onChange={(e) => set({ opacity: Number(e.target.value) / 100 })}
            aria-label="Opacity"
          />
        </label>
        {el.box && (
          <button
            type="button"
            className="tool-btn"
            onClick={() => onChange(withBox(el, undefined))}
            title="Put it back where the template has it"
          >
            <RotateCcw size={14} /> Reset position
          </button>
        )}
      </div>
    </details>
  );
}

const KIND_LABEL: Record<DeckElement['kind'], string> = {
  text: 'Text',
  image: 'Image',
  button: 'Button',
  icon: 'Icon',
  lineart: 'Line art',
};

const PLACEHOLDER: Record<DeckElement['kind'], string> = {
  text: 'Ask AI, e.g. “make this more polite” or “shorter, more confident”',
  image: 'Ask AI, e.g. “show this in a phone mockup”',
  button: 'Ask AI, e.g. “make the label more inviting”',
  icon: 'Ask AI, e.g. “pick an icon that means security”',
  lineart: 'Ask AI, e.g. “use something about growth”',
};

export interface EditBarProps {
  path: string | null;
  element: DeckElement | null;
  busy: boolean;
  error: string | null;
  onAsk: (instruction: string) => void;
  onChange: (el: DeckElement) => void;
  /** The selected text is being typed in: show selection formatting instead of whole-text styles. */
  typing: boolean;
  brand: string;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  /** The selected image is in crop mode. */
  cropping?: boolean;
  onCrop?: (on: boolean) => void;
}

export function EditBar({
  path,
  element,
  busy,
  error,
  onAsk,
  onChange,
  typing,
  brand,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  cropping,
  onCrop,
}: EditBarProps) {
  const [prompt, setPrompt] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || !element || busy) return;
    onAsk(prompt.trim());
    setPrompt('');
  };

  const [uploading, setUploading] = useState(false);
  const upload = (file: File | undefined) => {
    if (!file || (element?.kind !== 'image' && element?.kind !== 'icon')) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result);
      setUploading(true);
      try {
        // Store the file in Supabase Storage; the deck keeps only its URL.
        const { url } = await api.uploadImage(dataUrl);
        onChange(element.kind === 'image' ? { ...element, src: url, crop: undefined } : { ...element, src: url });
      } catch {
        // No storage (API offline or Supabase not set up): keep the image inline as before.
        onChange(element.kind === 'image' ? { ...element, src: dataUrl, crop: undefined } : { ...element, src: dataUrl });
      } finally {
        setUploading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="editbar" onMouseDown={(e) => e.stopPropagation()}>
      <div className="editbar-target">
        {element ? (
          <span className="chip">
            {KIND_LABEL[element.kind]}
            {element.kind === 'text' && <em>{element.role}</em>}
            <small>{path}</small>
          </span>
        ) : (
          <span className="chip muted">
            <MousePointerClick size={14} /> Click to select and drag · double-click text to type · hold Alt to overlap
          </span>
        )}
      </div>

      {element?.kind === 'text' &&
        (typing ? <RichControls brand={brand} /> : <TextControls el={element} onChange={onChange} />)}

      {element?.kind === 'image' && cropping && (
        <div className="editbar-controls">
          <span className="crop-hint">Drag the picture · scroll to zoom</span>
          <label className="num-field range" title="Zoom">
            <span>{Math.round((element.crop?.zoom ?? 1) * 100)}%</span>
            <input
              type="range"
              className="ui-range"
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              style={{ '--f': ((element.crop?.zoom ?? 1) - 1) / (MAX_ZOOM - 1) } as CSSProperties}
              value={element.crop?.zoom ?? 1}
              onChange={(e) =>
                onChange({ ...element, crop: cleanCrop({ ...(element.crop ?? DEFAULT_CROP), zoom: Number(e.target.value) }) })
              }
              aria-label="Zoom"
            />
          </label>
          {element.crop && (
            <button
              type="button"
              className="tool-btn"
              onClick={() => onChange({ ...element, crop: undefined })}
              title="Show the picture as the layout places it"
            >
              <RotateCcw size={14} /> Reset
            </button>
          )}
          <button type="button" className="tool-btn on" onClick={() => onCrop?.(false)} title="Finish cropping (Enter)">
            <Check size={14} /> Done
          </button>
        </div>
      )}

      {element?.kind === 'image' && !cropping && (
        <div className="editbar-controls">
          <input
            className="field"
            placeholder="Image URL"
            defaultValue={element.src.startsWith('data:') ? '' : element.src}
            key={element.src.slice(0, 64)}
            onBlur={(e) =>
              e.target.value !== element.src && e.target.value && onChange({ ...element, src: e.target.value, crop: undefined })
            }
          />
          <button
            type="button"
            className="tool-btn"
            onClick={() => fileRef.current?.click()}
            title="Upload image"
            disabled={uploading}
          >
            {uploading ? <Loader2 size={15} className="spin" /> : <ImageUp size={15} />}{' '}
            {uploading ? 'Uploading…' : 'Upload'}
          </button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
          <select
            className="field"
            value={element.frame}
            onChange={(e) => onChange({ ...element, frame: e.target.value as MockupFrame })}
            aria-label="Mockup frame"
          >
            <option value="browser">Browser</option>
            <option value="laptop">Laptop</option>
            <option value="phone">Phone</option>
            <option value="none">No frame</option>
          </select>
          {element.src && onCrop && (
            <button type="button" className="tool-btn" onClick={() => onCrop(true)} title="Crop: move and zoom the picture inside its frame">
              <Crop size={14} /> Crop
            </button>
          )}
          {element.src && (
            <button
              type="button"
              className="tool-btn"
              onClick={() => onChange({ ...element, src: '', crop: undefined })}
              title="Remove image"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      )}

      {element?.kind === 'button' && (
        <div className="editbar-controls">
          <input
            className="field"
            key={`l-${element.label}`}
            defaultValue={element.label}
            aria-label="Button label"
            onBlur={(e) => e.target.value !== element.label && onChange({ ...element, label: e.target.value })}
          />
          <input
            className="field"
            key={`h-${element.href}`}
            defaultValue={element.href}
            aria-label="Button link"
            onBlur={(e) => e.target.value !== element.href && onChange({ ...element, href: e.target.value })}
          />
        </div>
      )}

      {element?.kind === 'icon' && (
        <div className="editbar-controls">
          <button
            type="button"
            className="tool-btn"
            onClick={() => fileRef.current?.click()}
            title="Upload a logo or icon (SVG or PNG)"
            disabled={uploading}
          >
            {uploading ? <Loader2 size={15} className="spin" /> : <ImageUp size={15} />}{' '}
            {uploading ? 'Uploading…' : 'Upload logo'}
          </button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
          {element.src ? (
            <button
              type="button"
              className="tool-btn"
              onClick={() => onChange({ ...element, src: undefined })}
              title="Use a built-in icon instead"
            >
              <Trash2 size={14} /> Use icon
            </button>
          ) : null}
          <select
            disabled={!!element.src}
            className="field"
            value={element.name}
            onChange={(e) => onChange({ ...element, name: e.target.value as IconName })}
            aria-label="Icon"
          >
            {ICON_NAMES.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </div>
      )}

      {element?.kind === 'lineart' && (
        <div className="editbar-controls">
          <select
            className="field"
            value={element.name}
            onChange={(e) => onChange({ ...element, name: e.target.value as LineArtName })}
            aria-label="Line art"
          >
            {LINEART_NAMES.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </div>
      )}

      {element && !typing && <BoxControls el={element} onChange={onChange} />}

      {element && (
        <form className="ask" onSubmit={submit}>
          <Sparkles size={15} className="ask-icon" />
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={PLACEHOLDER[element.kind]}
            disabled={busy}
            aria-label="Ask AI to change this element"
          />
          <button type="submit" className="tool-btn" disabled={busy || !prompt.trim()}>
            {busy ? <Loader2 size={15} className="spin" /> : 'Ask AI'}
          </button>
        </form>
      )}

      <div className="editbar-actions">
        {error && (
          <span className="editbar-error" title={error}>
            {error}
          </span>
        )}
        <button
          type="button"
          className="tog"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          <Undo2 size={14} />
        </button>
        <button
          type="button"
          className="tog"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo"
        >
          <Redo2 size={14} />
        </button>
      </div>
    </div>
  );
}
