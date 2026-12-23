'use client';

import { useRef, useState } from 'react';
import { ImagePlus, Loader2, Plus, Trash2, X } from 'lucide-react';
import type { BrandKit, BrandKitInput } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { useUndo } from '@/lib/undo';
import { deleteLater } from '@/lib/deleteLater';
import { uploadFile } from '@/lib/images';
import { FontSelect } from '@/components/controls';

/** Create or edit a brand kit: name, colors, heading / text fonts, logos. */
export function BrandKitEditor({
  kit,
  onSaved,
  onDeleted,
  onClose,
}: {
  kit: BrandKit | null;
  onSaved: (k: BrandKit) => void;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(kit?.name ?? '');
  const [colors, setColors] = useState(kit?.colors ?? [{ name: 'Primary', hex: '#2f6bff' }]);
  const [fonts, setFonts] = useState(kit?.fonts ?? {});
  const undo = useUndo();
  const [logos, setLogos] = useState(kit?.logos ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    const input: BrandKitInput = { name: name.trim() || 'Brand kit', colors, fonts, logos };
    try {
      onSaved(kit ? await api.updateBrandKit(kit.id, input) : await api.createBrandKit(input));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  const remove = () => {
    if (!kit) return;
    deleteLater({ kind: 'kit', id: kit.id, path: `/brand-kits/${kit.id}`, text: `Deleted the brand kit “${kit.name}”` });
    onDeleted();
  };

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal kit-editor" role="dialog" aria-modal="true" aria-labelledby="kit-title">
        <header className="modal-head">
          <div>
            <h2 id="kit-title">{kit ? 'Edit brand kit' : 'New brand kit'}</h2>
            <p>A client’s colors, fonts and logos. Apply it to a deck from Deck → Brand kit; the colors also show in every color picker.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" disabled={busy}>
            <X size={18} />
          </button>
        </header>
        <div className="modal-body kit-body">
          <label className="kit-field">
            <span>Name</span>
            <input className="field" value={name} placeholder="e.g. Doreen Group" onChange={(e) => setName(e.target.value)} autoFocus={!kit} />
          </label>

          <div className="kit-field">
            <span>Colors · the first is the brand color</span>
            <div className="kit-colors">
              {colors.map((c, i) => (
                <div className="kit-color" key={i}>
                  <label className="kit-swatch" style={{ background: c.hex }}>
                    <input
                      type="color"
                      value={c.hex}
                      onChange={(e) => setColors(colors.map((x, j) => (j === i ? { ...x, hex: e.target.value } : x)))}
                    />
                  </label>
                  <input
                    className="field"
                    value={c.name}
                    placeholder="Name"
                    onChange={(e) => setColors(colors.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                  />
                  <input
                    className="field mono"
                    value={c.hex}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setColors(colors.map((x, j) => (j === i ? { ...x, hex: v.startsWith('#') ? v : `#${v}` } : x)));
                    }}
                  />
                  <button type="button" className="icon-btn" onClick={() => {
                      const was = colors[i];
                      setColors(colors.filter((_, j) => j !== i));
                      undo.offer('Removed the color', () => setColors((l) => [...l.slice(0, i), was, ...l.slice(i)]));
                    }} aria-label="Remove color">
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              {colors.length < 16 && (
                <button type="button" className="tool-btn" onClick={() => setColors([...colors, { name: '', hex: '#111114' }])}>
                  <Plus size={14} /> Add color
                </button>
              )}
            </div>
          </div>

          <div className="kit-row">
            <label className="kit-field">
              <span>Heading font</span>
              <FontSelect value={fonts.display} onChange={(display) => setFonts({ ...fonts, display })} empty="Deck default (Poppins)" />
            </label>
            <label className="kit-field">
              <span>Text font</span>
              <FontSelect value={fonts.body} onChange={(body) => setFonts({ ...fonts, body })} empty="Deck default (Inter Tight)" />
            </label>
          </div>

          <div className="kit-field">
            <span>Logos · the first becomes the client logo</span>
            <div className="kit-logos">
              {logos.map((l, i) => (
                <div className="kit-logo" key={l.src + i}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={l.src} alt={l.name} />
                  <input
                    className="field"
                    value={l.name}
                    placeholder="e.g. White version"
                    onChange={(e) => setLogos(logos.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                  />
                  <button type="button" className="icon-btn" onClick={() => {
                      const was = logos[i];
                      setLogos(logos.filter((_, j) => j !== i));
                      undo.offer('Removed the logo', () => setLogos((l) => [...l.slice(0, i), was, ...l.slice(i)]));
                    }} aria-label="Remove logo">
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              <button type="button" className="kit-logo-add" onClick={() => file.current?.click()} disabled={busy}>
                {busy ? <Loader2 size={18} className="spin" /> : <ImagePlus size={18} />} Upload logo
              </button>
              <input
                ref={file}
                type="file"
                accept="image/*"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  setBusy(true);
                  try {
                    const src = await uploadFile(f);
                    setLogos([...logos, { name: f.name.replace(/\.[^.]+$/, ''), src }]);
                  } catch (err) {
                    setError((err as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </div>
          </div>
          {error && <p className="notice">{error}</p>}
        </div>
        <footer className="scene-code-foot">
          {kit && (
            <button type="button" className="tool-btn danger mockup-delete" onClick={remove} disabled={busy}>
              <Trash2 size={14} /> Delete
            </button>
          )}
          <button type="button" className="tool-btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="primary-btn" onClick={save} disabled={busy}>
            {kit ? 'Save' : 'Create kit'}
          </button>
        </footer>
      </div>
    </div>
  );
}
