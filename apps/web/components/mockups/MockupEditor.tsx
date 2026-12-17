'use client';

import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { ImageUp, Loader2, Plus, RotateCw, ScanSearch, Sparkles, Trash2, X } from 'lucide-react';
import {
  MAX_SCENE_SCREENS,
  MOCKUP_DEVICES,
  SCREEN_SHAPES,
  sceneScreens,
  defaultScreen,
  quadRatio,
  type DeviceScene,
  type MockupDevice,
  type MockupItem,
} from '@pm-deck/shared';
import { api } from '@/lib/api';
import { uploadFile } from '@/lib/images';
import { eraseScreen, findScreens, photoForAi, sampleScreen, snapScreen, turnCorners } from '@/lib/mockups';
import { Mockup } from '@/components/deck/Mockup';
import { cls } from '@/components/deck/elements';
import { confirmDialog } from '@/lib/dialog';

type Quad = [number, number][];
/** One screen being edited: corners, device, picked shape (null = as the corners are). */
type Scr = { quad: Quad; screen: number | null; device: MockupDevice };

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
  const [photo, setPhoto] = useState<{ src: string; w: number; h: number; file?: File } | null>(
    mockup ? { src: mockup.src, w: mockup.w, h: mockup.h } : null,
  );
  /** Every screen in the photo (a laptop and a phone…); the first is the mockup's main screen. */
  const [screens, setScreens] = useState<Scr[]>(
    mockup ? sceneScreens(mockup).map((sc) => ({ quad: sc.quad, screen: sc.screen, device: sc.device })) : [],
  );
  /** The screen being edited (its corners, device and shape). */
  const [cur, setCur] = useState(0);
  const [status, setStatus] = useState<'found' | 'manual' | 'ai' | null>(null);
  /** The photo's screens aren't see-through: AI finds them, and they are erased (from the corners) when saved. */
  const [opaque, setOpaque] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState('');
  /** Opaque photo: a small copy with the screens erased at the current corners, for the live preview. */
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const curScr: Scr | null = screens[Math.min(cur, screens.length - 1)] ?? null;
  const quad = curScr?.quad ?? null;
  const device: MockupDevice = curScr?.device ?? 'phone';
  const screen = curScr?.screen ?? null;
  /** Change the screen being edited. */
  const patchCur = (p: Partial<Scr> | ((sc: Scr) => Partial<Scr>)) =>
    setScreens((l) => l.map((sc, i) => (i === Math.min(cur, l.length - 1) ? { ...sc, ...(typeof p === 'function' ? p(sc) : p) } : sc)));
  const setQuad = (q: Quad | ((q: Quad) => Quad)) => patchCur((sc) => ({ quad: typeof q === 'function' ? q(sc.quad) : q }));
  /** A screen's shape: the one picked, else what its corners suggest. */
  const ratioOf = (sc: Scr) => sc.screen ?? (photo ? quadRatio(sc.quad, photo.w, photo.h) : 1);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);
  // Object URLs of picked files are freed when replaced or closed.
  useEffect(() => () => void (photo?.file && URL.revokeObjectURL(photo.src)), [photo]);
  // Opaque photo: keep a preview copy with the screens erased where the corners are now (redone when they settle).
  useEffect(() => {
    if (!opaque || !screens.length || !imgRef.current) return;
    const img = imgRef.current;
    let url = '';
    let gone = false;
    const t = setTimeout(async () => {
      const blob = await eraseScreen(
        img,
        screens.map((sc) => ({ quad: sc.quad, device: sc.device, ratio: ratioOf(sc) })),
        { maxSide: 1200 },
      ).catch(() => null);
      if (!blob || gone) return;
      url = URL.createObjectURL(blob);
      setPreviewSrc(url);
    }, 160);
    return () => {
      gone = true;
      clearTimeout(t);
      if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opaque, screens]);

  /** Screens from found corners: each one's device (AI's answer, else guessed from its shape) and shape. */
  const toScreens = (quads: Quad[], img: HTMLImageElement, devices?: MockupDevice[]): Scr[] =>
    quads.map((q, i) => {
      const r = quadRatio(q, img.naturalWidth, img.naturalHeight);
      const d = devices?.[i] ?? (r < 0.62 ? 'phone' : r < 0.9 ? 'tablet' : r < 1.95 ? 'laptop' : 'phone');
      return { quad: q, device: d, screen: defaultScreen(d, q, img.naturalWidth, img.naturalHeight) };
    });

  /** See-through screens: found in the photo itself. */
  const detect = async (src: string) => {
    try {
      const img = imgRef.current?.src === src ? imgRef.current : await loadImage(src);
      imgRef.current = img;
      const found = findScreens(img);
      setScreens(toScreens(found.quads, img));
      setCur(0);
      setStatus(found.found ? 'found' : 'manual');
    } catch {
      setStatus('manual');
    }
  };

  /** The screens aren't see-through: Claude finds every one, then their edges are snapped to the photo. */
  const findWithAi = async (img: HTMLImageElement) => {
    setAiBusy(true);
    setAiNote('');
    setError('');
    try {
      const res = await api.findScreen(photoForAi(img));
      if (imgRef.current !== img) return; // another photo was picked meanwhile
      if (!res.found || !res.screens?.length) {
        setStatus('manual');
        setAiNote(res.note || 'AI couldn’t find a screen in this photo.');
        return;
      }
      const quads = res.screens.map((sc) => snapScreen(img, sc.quad));
      setScreens(toScreens(quads, img, res.screens.map((sc) => sc.device)));
      setCur(0);
      setStatus('ai');
      if (res.note) setAiNote(res.note);
    } catch (e) {
      setStatus('manual');
      setError(`AI couldn’t look at this photo: ${(e as Error).message}`);
    } finally {
      setAiBusy(false);
    }
  };

  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|webp|avif|gif|jpeg)$/.test(f.type)) {
      setError('Use a PNG, WebP or JPEG photo.');
      return;
    }
    setError('');
    setAiNote('');
    const src = URL.createObjectURL(f);
    try {
      const img = await loadImage(src);
      imgRef.current = img;
      setPhoto({ src, w: img.naturalWidth, h: img.naturalHeight, file: f });
      if (!label.trim()) setLabel(f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 60));
      const found = findScreens(img);
      if (!found.found) {
        // No see-through screen (a plain photo, a JPEG): AI finds the screens, the editor erases them.
        setOpaque(true);
        setScreens([]);
        setStatus(null);
        await findWithAi(img);
        return;
      }
      setOpaque(false);
      setScreens(toScreens(found.quads, img));
      setCur(0);
      setStatus('found');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  /** Another screen in the same photo, placed by hand (starts as a box in the middle). */
  const addScreen = () => {
    if (!photo || screens.length >= MAX_SCENE_SCREENS) return;
    const n = screens.length;
    const o = (n % 3) * 0.06;
    const q: Quad = [
      [0.4 + o, 0.3 + o],
      [0.6 + o, 0.3 + o],
      [0.6 + o, 0.7 + o],
      [0.4 + o, 0.7 + o],
    ];
    setScreens((l) => [...l, { quad: q, device: 'phone', screen: null }]);
    setCur(n);
    setActive(0);
  };
  const removeScreen = (i: number) => {
    if (screens.length < 2) return;
    setScreens((l) => l.filter((_, j) => j !== i));
    setCur((c) => Math.max(0, c >= i ? c - 1 : c));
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
    setQuad((q) => q.map((c, j) => (j === i ? p : c)));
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
  const shapes = SCREEN_SHAPES.filter((sh) => sh.device === device);
  const others = SCREEN_SHAPES.filter((sh) => sh.device !== device);
  const screenValue = screen ?? own;
  const preset = SCREEN_SHAPES.find((sh) => Math.abs(sh.ratio - screenValue) < 1e-4);
  const multi = screens.length > 1;
  const deviceName = (d: MockupDevice) => MOCKUP_DEVICES.find((x) => x.value === d)?.label ?? 'Screen';

  // The mockup as it will render on slides, with a sample site on each screen.
  const scene: DeviceScene | null = useMemo(
    () =>
      photo && screens.length && !aiBusy
        ? {
            id: mockup?.id ?? 'draft',
            label,
            device: screens[0].device,
            src: opaque ? (previewSrc ?? photo.src) : photo.src,
            w: photo.w,
            h: photo.h,
            quad: screens[0].quad,
            screen: ratioOf(screens[0]),
            ...(multi ? { more: screens.slice(1).map((sc) => ({ quad: sc.quad, screen: ratioOf(sc), device: sc.device })) } : {}),
          }
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [photo, screens, label, mockup?.id, opaque, previewSrc, aiBusy, multi],
  );
  const samples = useMemo(() => screens.map((sc) => sampleScreen(ratioOf(sc))), 
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [screens.map((sc) => ratioOf(sc).toFixed(3)).join()]);

  const save = async () => {
    if (!photo || !screens.length) return;
    setBusy(true);
    setError('');
    try {
      let upload = photo.file;
      // Opaque photo: the saved picture has its screens erased at the final corners.
      if (opaque && imgRef.current && upload) {
        const blob = await eraseScreen(imgRef.current, screens.map((sc) => ({ quad: sc.quad, device: sc.device, ratio: ratioOf(sc) })));
        upload = new File([blob], `${upload.name.replace(/\.[^.]+$/, '')}-screen.png`, { type: 'image/png' });
      }
      const src = upload ? await uploadFile(upload) : photo.src;
      const [first, ...rest] = screens;
      const body = {
        label: label.trim() || 'Mockup',
        device: first.device,
        src,
        w: photo.w,
        h: photo.h,
        quad: first.quad,
        screen: ratioOf(first),
        more: rest.map((sc) => ({ quad: sc.quad, screen: ratioOf(sc), device: sc.device })),
      };
      onSaved(mockup ? await api.updateMockup(mockup.id, body) : await api.createMockup(body));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!mockup || !(await confirmDialog({ title: `Delete “${mockup.label}”?`, message: 'It leaves the mockup library. Decks that use it keep their copy.', confirmLabel: 'Delete mockup' }))) return;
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
              A photo of a device. A see-through screen (PNG or WebP) is found right away; any other photo, AI finds the
              screen and it’s erased when you save. Drag the corners to fine-tune. Pictures on slides are warped onto it.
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
                <span>
                  Any device photo (PNG, WebP or JPEG). <Sparkles size={12} /> AI finds the screen if it isn’t see-through
                </span>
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
                    {aiBusy && (
                      <div className="mockup-ai-busy" role="status">
                        <span className="mockup-ai-scan" />
                        <span className="mockup-ai-pill">
                          <Sparkles size={14} /> AI is finding the screen…
                        </span>
                      </div>
                    )}
                    {quad && !aiBusy && (
                      <>
                        <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden>
                          {/* the other screens, faint; the one being edited on top */}
                          {screens.map((sc, i) =>
                            i === cur ? null : (
                              <polygon key={i} points={sc.quad.map((p) => p.join(',')).join(' ')} className="mockup-quad is-other" />
                            ),
                          )}
                          <polygon points={quad.map((p) => p.join(',')).join(' ')} className="mockup-quad" />
                          <line x1={quad[0][0]} y1={quad[0][1]} x2={quad[1][0]} y2={quad[1][1]} className="mockup-top" />
                        </svg>
                        {multi &&
                          screens.map((sc, i) =>
                            i === cur ? null : (
                              <button
                                key={i}
                                type="button"
                                className="mockup-screen-tag"
                                style={{
                                  left: `${(sc.quad.reduce((t, p) => t + p[0], 0) / 4) * 100}%`,
                                  top: `${(sc.quad.reduce((t, p) => t + p[1], 0) / 4) * 100}%`,
                                }}
                                onClick={() => setCur(i)}
                                title={`Edit screen ${i + 1}`}
                              >
                                {i + 1} · {deviceName(sc.device)}
                              </button>
                            ),
                          )}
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
                <div className="mockup-screens" role="tablist" aria-label="Screens in this photo">
                  {screens.map((sc, i) => (
                    <span key={i} className={cls('mockup-screen-chip', i === cur && 'on')}>
                      <button type="button" role="tab" aria-selected={i === cur} onClick={() => setCur(i)}>
                        <b>{i + 1}</b> {deviceName(sc.device)}
                        {i === 0 && multi && <em>main</em>}
                      </button>
                      {multi && i === cur && (
                        <button type="button" className="mockup-screen-x" onClick={() => removeScreen(i)} aria-label={`Remove screen ${i + 1}`} title="Not a screen: remove it">
                          <X size={12} />
                        </button>
                      )}
                    </span>
                  ))}
                  <button
                    type="button"
                    className="mockup-screen-add"
                    onClick={addScreen}
                    disabled={aiBusy || screens.length >= MAX_SCENE_SCREENS}
                    title="Another device in this photo: add its screen and place its corners"
                  >
                    <Plus size={13} /> Screen
                  </button>
                </div>
                <div className="mockup-tools">
                  <span className={cls('mockup-status', status === 'manual' && 'warn', status === 'ai' && 'is-ai')}>
                    {aiBusy
                      ? 'AI is looking at the photo…'
                      : status === 'ai'
                        ? `AI found ${multi ? `${screens.length} screens` : 'the screen'}. Check the corners and drag to fine-tune; ${multi ? 'each slide picture gets one per screen, and they’re' : 'the screen is'} erased when you save.`
                        : status === 'found' && multi
                          ? `${screens.length} screens found; each shows its own picture on slides. Pick one above to fine-tune it.`
                        : status === 'found'
                          ? 'Screen found. Drag the corners to fine-tune (arrow keys nudge the selected one).'
                          : status === 'manual'
                            ? `${aiNote ? `${aiNote} ` : ''}Drag the four corners onto the screen.`
                            : 'Drag the corners to fine-tune; the amber edge is the top of the screen.'}
                  </span>
                  {opaque ? (
                    <button
                      type="button"
                      className="tool-btn"
                      onClick={() => imgRef.current && void findWithAi(imgRef.current)}
                      disabled={aiBusy}
                      title="Ask AI to find the screen again"
                    >
                      {aiBusy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />} Find with AI
                    </button>
                  ) : (
                    <button type="button" className="tool-btn" onClick={() => void detect(photo.src)} title="Find the see-through screen again">
                      <ScanSearch size={14} /> Find screen
                    </button>
                  )}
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
              accept="image/png,image/webp,image/avif,image/jpeg"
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
                <Mockup
                  frame={`scene:${scene.id}`}
                  scene={scene}
                  src={samples[0]}
                  screens={samples.slice(1).map((src) => ({ src }))}
                  alt="Sample site"
                />
              ) : (
                <span>{aiBusy ? 'Waiting for the screen…' : 'Preview'}</span>
              )}
            </div>
            <label className="mockup-field">
              <span>Name</span>
              <input className="field" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Phone · marble desk" />
            </label>
            <label className="mockup-field">
              <span>{multi ? `Device · screen ${cur + 1}` : 'Device'}</span>
              <select
                className="field"
                value={device}
                disabled={!curScr}
                onChange={(e) => {
                  const d = e.target.value as MockupDevice;
                  patchCur((sc) => ({ device: d, screen: photo ? defaultScreen(d, sc.quad, photo.w, photo.h) : sc.screen }));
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
              <span>{multi ? `Screen shape · screen ${cur + 1}` : 'Screen shape'}</span>
              <select
                className="field"
                value={preset ? String(preset.ratio) : 'own'}
                onChange={(e) => patchCur({ screen: e.target.value === 'own' ? null : Number(e.target.value) })}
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
          <button type="button" className="primary-btn" onClick={save} disabled={busy || aiBusy || !photo || !screens.length}>
            {busy && <Loader2 size={14} className="spin" />}
            {mockup ? 'Save' : 'Add to library'}
          </button>
        </footer>
      </div>
    </div>
  );
}
