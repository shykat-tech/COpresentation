'use client';

import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { ImageUp, Loader2, RotateCw, ScanSearch, Trash2, X } from 'lucide-react';
import {
  MOCKUP_DEVICES,
  SCREEN_SHAPES,
  defaultScreen,
  quadRatio,
  type DeviceScene,
  type MockupDevice,
  type MockupItem,
} from '@pm-deck/shared';
import { api } from '@/lib/api';
import { uploadFile } from '@/lib/images';
import { findScreen, sampleScreen, turnCorners } from '@/lib/mockups';
import { Mockup } from '@/components/deck/Mockup';
import { cls } from '@/components/deck/elements';

type Quad = [number, number][];

const CORNER_NAMES = ['top left', 'top right', 'bottom right', 'bottom left'];
const clampQ = (v: number) => Math.min(1.5, Math.max(-0.5, v));

/** Load a picture and wait until its size is known. */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not open that picture'));
    img.src = src;
  });
}

/**
 * Add or edit a library mockup: upload a photo whose screen is see-through, the screen is found automatically,
 * the four corners can be dragged (or nudged with the arrow keys) and a live preview shows a sample site on it.
 */
export function MockupEditor({
  mockup,
  onSaved,
  onDeleted,
  onClose,
}: {
  mockup: MockupItem | null;
  onSaved: (m: MockupItem) => void;
  onDeleted: (id: string) => void;
  onClose: () => void;
}) {
  const [label, setLabel] = useState(mockup?.label ?? '');
  const [device, setDevice] = useState<MockupDevice>(mockup?.device ?? 'phone');
  const [photo, setPhoto] = useState<{ src: string; w: number; h: number; file?: File } | null>(
    mockup ? { src: mockup.src, w: mockup.w, h: mockup.h } : null,
  );
  const [quad, setQuad] = useState<Quad | null>(mockup?.quad ?? null);
  const [screen, setScreen] = useState<number | null>(mockup?.screen ?? null);
  const [status, setStatus] = useState<'found' | 'manual' | null>(null);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  /** The PM picked the device themselves: a new photo doesn't guess it again. */
  const deviceChosen = useRef(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);
  // Object URLs of picked files are freed when replaced or closed.
  useEffect(() => () => void (photo?.file && URL.revokeObjectURL(photo.src)), [photo]);

  const detect = async (src: string) => {
    try {
      const img = imgRef.current?.src === src ? imgRef.current : await loadImage(src);
      imgRef.current = img;
      const guess = findScreen(img);
      setQuad(guess.quad);
      setStatus(guess.found ? 'found' : 'manual');
      return guess.quad;
    } catch {
      setStatus('manual');
      return null;
    }
  };

  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|webp|avif|gif)$/.test(f.type)) {
      setError(
        f.type === 'image/jpeg'
          ? 'JPEG pictures can’t be see-through. Erase the screen in a photo editor and export a PNG or WebP.'
          : 'Use a PNG or WebP picture with a see-through screen.',
      );
      return;
    }
    setError('');
    const src = URL.createObjectURL(f);
    try {
      const img = await loadImage(src);
      imgRef.current = img;
      setPhoto({ src, w: img.naturalWidth, h: img.naturalHeight, file: f });
      const q = await detect(src);
      if (q) {
        // A new mockup: guess the device from the screen's shape (the PM can change it).
        let d = device;
        if (!mockup && !deviceChosen.current) {
          const r = quadRatio(q, img.naturalWidth, img.naturalHeight);
          d = r < 0.62 ? 'phone' : r < 0.9 ? 'tablet' : r < 1.95 ? 'laptop' : 'phone';
          setDevice(d);
        }
        setScreen(defaultScreen(d, q, img.naturalWidth, img.naturalHeight));
      }
      if (!label.trim()) setLabel(f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 60));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // ---- corners: drag on the photo, arrow keys for fine moves ----
  const drag = useRef<number | null>(null);
  const toFrac = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = stage.current!.getBoundingClientRect();
    return [clampQ((e.clientX - r.left) / r.width), clampQ((e.clientY - r.top) / r.height)];
  };
  const onHandleDown = (i: number) => (e: RPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = i;
    setActive(i);
  };
  const onMove = (e: RPointerEvent) => {
    if (drag.current === null || !quad) return;
    const i = drag.current;
    const p = toFrac(e);
    setQuad((q) => q && q.map((c, j) => (j === i ? p : c)));
  };
  const onUp = () => (drag.current = null);
  const onKey = (e: React.KeyboardEvent) => {
    if (!quad || !photo) return;
    const step = (e.shiftKey ? 10 : 1) / Math.max(photo.w, photo.h);
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (e.key === 'Tab' && !e.shiftKey) return;
    if (/^[1-4]$/.test(e.key)) {
      setActive(+e.key - 1);
      return;
    }
    if (!d) return;
    e.preventDefault();
    setQuad(quad.map((c, j) => (j === active ? [clampQ(c[0] + d[0]), clampQ(c[1] + d[1])] : c)));
  };

  const own = photo && quad ? quadRatio(quad, photo.w, photo.h) : 1;
  const shapes = SCREEN_SHAPES.filter((s) => s.device === device);
  const others = SCREEN_SHAPES.filter((s) => s.device !== device);
  const screenValue = screen ?? own;
  const preset = SCREEN_SHAPES.find((s) => Math.abs(s.ratio - screenValue) < 1e-4);

  // The mockup as it will render on slides, with a sample site on its screen.
  const scene: DeviceScene | null = useMemo(
    () =>
      photo && quad
        ? { id: mockup?.id ?? 'draft', label, device, src: photo.src, w: photo.w, h: photo.h, quad, screen: screenValue }
        : null,
    [photo, quad, screenValue, label, device, mockup?.id],
  );
  const sample = useMemo(() => sampleScreen(screenValue), [screenValue]);

  const save = async () => {
    if (!photo || !quad) return;
    setBusy(true);
    setError('');
    try {
      const src = photo.file ? await uploadFile(photo.file) : photo.src;
      const body = { label: label.trim() || 'Mockup', device, src, w: photo.w, h: photo.h, quad, screen: screenValue };
      onSaved(mockup ? await api.updateMockup(mockup.id, body) : await api.createMockup(body));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!mockup || !confirm(`Delete “${mockup.label}” from the library? Decks that use it keep their copy.`)) return;
    setBusy(true);
    try {
      await api.deleteMockup(mockup.id);
      onDeleted(mockup.id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal mockup-editor" role="dialog" aria-modal="true" aria-labelledby="mockup-editor-title">
        <header className="modal-head">
          <div>
            <h2 id="mockup-editor-title">{mockup ? 'Edit mockup' : 'New mockup'}</h2>
            <p>
              A photo of a device whose screen is see-through (PNG or WebP). The screen is found for you; drag the corners
              to fine-tune. Pictures on slides are warped onto that screen.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" disabled={busy}>
            <X size={18} />
          </button>
        </header>

        <div className="modal-body mockup-editor-body">
          <div className="mockup-edit-col">
            {!photo ? (
              <button
                type="button"
                className={cls('mockup-drop', over && 'is-over')}
                onClick={() => file.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(true);
                }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(false);
                  void pick(e.dataTransfer.files?.[0]);
                }}
              >
                <ImageUp size={22} />
                <strong>Drop a mockup photo or click to choose</strong>
                <span>PNG or WebP with the screen erased to transparent</span>
              </button>
            ) : (
              <>
                <div
                  className="mockup-stage mockup-fit"
                  style={{ ['--r' as string]: photo.w / photo.h }}
                  tabIndex={0}
                  onKeyDown={onKey}
                  aria-label="Screen corners: drag them, or press 1 to 4 to pick one and move it with the arrow keys"
                >
                  <div ref={stage} className="mockup-stage-inner" onPointerMove={onMove} onPointerUp={onUp}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.src} alt="" draggable={false} />
                    {quad && (
                      <>
                        <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden>
                          <polygon points={quad.map((p) => p.join(',')).join(' ')} className="mockup-quad" />
                          <line x1={quad[0][0]} y1={quad[0][1]} x2={quad[1][0]} y2={quad[1][1]} className="mockup-top" />
                        </svg>
                        {quad.map(([x, y], i) => (
                          <span
                            key={i}
                            className={cls('mockup-handle', i === active && 'on')}
                            style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
                            onPointerDown={onHandleDown(i)}
                            title={`Screen ${CORNER_NAMES[i]}`}
                          >
                            {i + 1}
                          </span>
                        ))}
                      </>
                    )}
                  </div>
                </div>
                <div className="mockup-tools">
                  <span className={cls('mockup-status', status === 'manual' && 'warn')}>
                    {status === 'found'
                      ? 'Screen found. Drag the corners to fine-tune (arrow keys nudge the selected one).'
                      : status === 'manual'
                        ? 'No see-through screen found: drag the four corners onto the screen.'
                        : 'Drag the corners to fine-tune; the amber edge is the top of the screen.'}
                  </span>
                  <button type="button" className="tool-btn" onClick={() => void detect(photo.src)} title="Find the see-through screen again">
                    <ScanSearch size={14} /> Find screen
                  </button>
                  <button
                    type="button"
                    className="tool-btn"
                    onClick={() => quad && setQuad(turnCorners(quad))}
                    title="The device is turned: move the screen's top to the next side"
                  >
                    <RotateCw size={14} /> Turn
                  </button>
                  <button type="button" className="tool-btn" onClick={() => file.current?.click()}>
                    <ImageUp size={14} /> Replace
                  </button>
                </div>
              </>
            )}
            <input
              ref={file}
              type="file"
              accept="image/png,image/webp,image/avif"
              hidden
              onChange={(e) => {
                void pick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>

          <div className="mockup-side-col">
            <div className="mockup-preview mockup-fit" style={scene ? { ['--r' as string]: scene.w / scene.h } : undefined}>
              {scene ? (
                <Mockup frame={`scene:${scene.id}`} scene={scene} src={sample} alt="Sample site" />
              ) : (
                <span>Preview</span>
              )}
            </div>
            <label className="mockup-field">
              <span>Name</span>
              <input className="field" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Phone · marble desk" />
            </label>
            <label className="mockup-field">
              <span>Device</span>
              <select
                className="field"
                value={device}
                onChange={(e) => {
                  const d = e.target.value as MockupDevice;
                  setDevice(d);
                  deviceChosen.current = true;
                  if (photo && quad) setScreen(defaultScreen(d, quad, photo.w, photo.h));
                }}
              >
                {MOCKUP_DEVICES.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="mockup-field">
              <span>Screen shape</span>
              <select
                className="field"
                value={preset ? String(preset.ratio) : 'own'}
                onChange={(e) => setScreen(e.target.value === 'own' ? own : Number(e.target.value))}
                disabled={!quad}
              >
                {shapes.map((s) => (
                  <option key={s.label} value={String(s.ratio)}>
                    {s.label}
                  </option>
                ))}
                <option value="own">As the corners are ({own.toFixed(2)} : 1)</option>
                {others.length > 0 && (
                  <optgroup label="Other devices">
                    {others.map((s) => (
                      <option key={s.label} value={String(s.ratio)}>
                        {s.label}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <small>The shape of the picture before it’s laid on the screen. A tilted photo looks shorter than the real screen.</small>
            </label>
            {error && <p className="scene-code-warn">{error}</p>}
          </div>
        </div>

        <footer className="scene-code-foot">
          {mockup && (
            <button type="button" className="tool-btn danger mockup-delete" onClick={remove} disabled={busy}>
              <Trash2 size={14} /> Delete
            </button>
          )}
          <button type="button" className="tool-btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="primary-btn" onClick={save} disabled={busy || !photo || !quad}>
            {busy && <Loader2 size={14} className="spin" />}
            {mockup ? 'Save' : 'Add to library'}
          </button>
        </footer>
      </div>
    </div>
  );
}
