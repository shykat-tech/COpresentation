'use client';

import { useEffect, useRef, useState } from 'react';
import { ImageUp, Loader2, Trash2, Wand2, X } from 'lucide-react';
import { LOGO_SCOPES, type LogoInput, type LogoItem, type LogoScope } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { useUndo } from '@/lib/undo';
import { deleteLater } from '@/lib/deleteLater';
import { prepareImage, uploadFile } from '@/lib/images';
import { hasClearBackground, inkTone, loadLogos, nameFromFile, trimLogo, useInkTone, whiteVersion } from '@/lib/logos';
import { cls } from '@/components/deck/elements';
import { confirmDialog } from '@/lib/dialog';

type Draft = Required<LogoInput>;

const BLANK: Draft = { name: '', onLight: '', onDark: '', industry: '', scope: 'local', tags: [], url: '' };
const SCOPE_LABEL: Record<LogoScope, string> = { local: 'Local', international: 'International' };

/** One version of the logo, shown on the page color it is for. Click or drop a file to replace it. */
function LogoSlot({
  tone,
  src,
  busy,
  onFile,
  onClear,
  hint,
}: {
  tone: 'light' | 'dark';
  src: string;
  busy: boolean;
  onFile: (f: File) => void;
  onClear: () => void;
  hint: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const ink = useInkTone(src || undefined);
  return (
    <div className="logo-slot-wrap">
      <span className="logo-slot-label">{tone === 'light' ? 'On light pages' : 'On dark pages'}</span>
      <div
        className={cls('logo-slot', `on-${tone}`, !src && 'is-empty', over && 'is-over', ink === tone && 'is-clash')}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/'));
          if (f) onFile(f);
        }}
      >
        <button type="button" className="logo-slot-btn" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? (
            <Loader2 size={18} className="spin" />
          ) : src ? (
            // Uploaded pictures live in Storage (any host): a plain img, like the other libraries.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt="" />
          ) : (
            <span>
              <ImageUp size={16} /> {hint}
            </span>
          )}
        </button>
        {src && !busy && (
          <button type="button" className="icon-btn logo-slot-x" onClick={onClear} aria-label="Remove this version">
            <X size={14} />
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/png,image/svg+xml,image/webp,image/avif,image/jpeg"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) onFile(f);
          }}
        />
      </div>
    </div>
  );
}

export function LogoEditor({
  logo,
  industries,
  onSaved,
  onDeleted,
  onClose,
}: {
  logo: LogoItem | null;
  industries: string[];
  onSaved: (l: LogoItem) => void;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() =>
    logo
      ? { name: logo.name, onLight: logo.onLight, onDark: logo.onDark, industry: logo.industry, scope: logo.scope, tags: logo.tags, url: logo.url }
      : BLANK,
  );
  const [tagsText, setTagsText] = useState(draft.tags.join(', '));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<'save' | 'delete' | 'light' | 'dark' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const undo = useUndo();
  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
  };

  const close = async () => {
    if (dirty && !(await confirmDialog({ title: 'Close without saving?', message: 'Your changes to this logo are lost.', confirmLabel: 'Discard changes', cancelLabel: 'Keep editing' }))) return;
    onClose();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const [note, setNote] = useState<string | null>(null);
  const upload = async (tone: 'light' | 'dark', file: File) => {
    setError(null);
    setNote(null);
    setBusy(tone);
    try {
      // Cut the empty border off (PNG / WebP / AVIF / JPEG), so the logo sits centered everywhere; SVGs go up as they are.
      let url: string;
      const trimmed = /^image\/(png|webp|avif|jpeg)$/.test(file.type) ? await trimLogo(await prepareImage(file)).catch(() => null) : null;
      if (trimmed) url = (await api.uploadImage(trimmed)).url;
      else url = await uploadFile(file);
      // Light ink dropped on "light pages" (or dark ink on "dark pages") belongs in the other slot, if that is free.
      const ink = await inkTone(trimmed ?? url);
      const other = tone === 'light' ? draft.onDark : draft.onLight;
      let slot = tone;
      if (ink && ink === tone && !other) {
        slot = tone === 'light' ? 'dark' : 'light';
        setNote(
          slot === 'dark'
            ? 'This logo has light ink, so it’s set for dark pages. Light pages show it in black until you add a version for them.'
            : 'This logo has dark ink, so it’s set for light pages. Dark pages show it in white until you add a version for them.',
        );
      }
      set(slot === 'light' ? { onLight: url } : { onDark: url });
      // A new client: the file name is a good first guess at the name.
      if (!draft.name.trim()) set({ name: nameFromFile(file.name) });
    } catch (err) {
      setError(`Upload failed: ${(err as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  /** The missing version from the other one: all its ink in white (for dark pages) or near-black (for light pages). */
  const makeOther = async (to: 'light' | 'dark') => {
    const from = to === 'dark' ? draft.onLight : draft.onDark;
    if (!from) return;
    setError(null);
    setNote(null);
    if (!(await hasClearBackground(from))) {
      setError(`This logo sits on a solid background, so a one-color version would be a ${to === 'dark' ? 'white' : 'black'} box. Upload that version instead.`);
      return;
    }
    setBusy(to);
    try {
      const url = (await api.uploadImage(await whiteVersion(from, to === 'dark' ? '#ffffff' : '#111111'))).url;
      set(to === 'dark' ? { onDark: url } : { onLight: url });
    } catch (err) {
      setError(`Could not make that version: ${(err as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    const body: LogoInput = {
      ...draft,
      name: draft.name.trim(),
      tags: tagsText.split(',').map((t) => t.trim()).filter(Boolean),
    };
    if (!body.name) return setError('Give the logo a client name.');
    if (!body.onLight && !body.onDark) return setError('Add the logo picture.');
    setBusy('save');
    setError(null);
    try {
      const saved = logo ? await api.updateLogo(logo.id, body) : await api.addLogo(body);
      setDirty(false);
      void loadLogos(true);
      onSaved(saved);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const remove = () => {
    if (!logo) return;
    deleteLater({ kind: 'logo', id: logo.id, path: `/logos/${logo.id}`, text: `Deleted “${logo.name}”` });
    onDeleted();
  };

  return (
    <div className="lib-detail-wrap" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <aside className="lib-detail logo-editor" role="dialog" aria-modal="true" aria-label={logo ? `Logo: ${logo.name}` : 'New logo'}>
        <header className="lib-detail-head">
          <div>
            <h2>{logo ? logo.name || 'Untitled logo' : 'New logo'}</h2>
            <p>Decks show the version that suits each page. Fixing a logo here fixes it in every deck.</p>
          </div>
          <button type="button" className="icon-btn" onClick={close} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="logo-slots">
          <LogoSlot
            tone="light"
            src={draft.onLight}
            busy={busy === 'light'}
            hint="Upload (dark ink)"
            onFile={(f) => upload('light', f)}
            onClear={() => {
              const was = draft.onLight;
              set({ onLight: '' });
              undo.offer('Removed the version for light pages', () => setDraft((d) => (d.onLight ? d : { ...d, onLight: was })));
            }}
          />
          <LogoSlot
            tone="dark"
            src={draft.onDark}
            busy={busy === 'dark'}
            hint="Upload (light ink)"
            onFile={(f) => upload('dark', f)}
            onClear={() => {
              const was = draft.onDark;
              set({ onDark: '' });
              undo.offer('Removed the version for dark pages', () => setDraft((d) => (d.onDark ? d : { ...d, onDark: was })));
            }}
          />
        </div>
        {draft.onLight && !draft.onDark && (
          <button type="button" className="tool-btn logo-white-btn" onClick={() => void makeOther('dark')} disabled={busy !== null}>
            <Wand2 size={14} /> Make the white version for dark pages
          </button>
        )}
        {draft.onDark && !draft.onLight && (
          <button type="button" className="tool-btn logo-white-btn" onClick={() => void makeOther('light')} disabled={busy !== null}>
            <Wand2 size={14} /> Make the dark version for light pages
          </button>
        )}
        {note && <p className="logo-note">{note}</p>}

        <div className="lib-fields">
          <label className="wide">
            Client
            <input className="field" value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="Bata Global" autoFocus={!logo} />
          </label>
          <label>
            Industry
            <input className="field" list="logo-industries" value={draft.industry} onChange={(e) => set({ industry: e.target.value })} placeholder="Retail" />
            <datalist id="logo-industries">
              {industries.map((i) => (
                <option key={i} value={i} />
              ))}
            </datalist>
          </label>
          <label>
            Group on the Clientele slide
            <select className="field" value={draft.scope} onChange={(e) => set({ scope: e.target.value as LogoScope })}>
              {LOGO_SCOPES.map((s) => (
                <option key={s} value={s}>
                  {SCOPE_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="wide">
            Tags (comma separated)
            <input
              className="field"
              value={tagsText}
              onChange={(e) => {
                setTagsText(e.target.value);
                setDirty(true);
              }}
              placeholder="conglomerate, fashion, e-commerce"
            />
          </label>
          <label className="wide">
            Website (optional)
            <input className="field" value={draft.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://" />
          </label>
        </div>

        {error && <p className="notice">{error}</p>}

        <footer className="lib-detail-foot work-foot">
          {logo && (
            <button type="button" className="tool-btn danger" onClick={remove} disabled={busy !== null}>
              <Trash2 size={14} /> Delete
            </button>
          )}
          <span className="work-foot-gap" />
          <button type="button" className="tool-btn" onClick={close}>
            Cancel
          </button>
          <button type="button" className="save-btn" onClick={save} disabled={busy !== null || (!dirty && !!logo)}>
            {busy === 'save' ? <Loader2 size={14} className="spin" /> : null} {logo ? 'Save changes' : 'Add to logos'}
          </button>
        </footer>
      </aside>
    </div>
  );
}

export { SCOPE_LABEL };
