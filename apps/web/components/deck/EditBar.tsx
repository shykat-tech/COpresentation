'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { FloatBar } from './FloatBar';
import { PageControls, PageSettings } from './PageControls';
import { PageDialog } from './PageDialog';
import { WidgetDialog } from './WidgetDialog';
import { PresetEditor, presetLabel } from './WidgetData';
import {
  AlignCenter,
  Droplet,
  FlipHorizontal2,
  FlipVertical2,
  Blend,
  ImageOff,
  ChevronDown,
  ChevronsDown,
  ChevronsUp,
  MonitorSmartphone,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignLeft,
  PanelRight,
  Play,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  ArrowDown,
  ArrowUp,
  Bold,
  ClipboardPaste,
  Code2,
  Copy,
  CopyPlus,
  Eye,
  EyeOff,
  Film,
  Link2,
  Lock,
  LockOpen,
  MoreHorizontal,
  Paintbrush,
  PlusSquare,
  SlidersHorizontal,
  Type,
  Unlock,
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
  Strikethrough,
  Trash2,
  Ruler,
  ImagePlus as ImageIcon,
  Underline,
  Undo2,
  Scissors,
  Group,
  Ungroup,
  Sparkle,
  PenLine,
  QrCode as QrCodeIcon,
  Layers,
  ChevronUp,
  GripVertical,
  Square,
  Camera,
  Eraser,
  ZoomIn,
  ZoomOut,
  Crosshair,
  Shapes,
  Calculator,
  ListOrdered,
  ToggleRight,
  SwatchBook,
  Sparkles,
} from 'lucide-react';
import {
  ANIM_KINDS,
  ICON_NAMES,
  SHAPE_KINDS,
  SHAPE_POINTS,
  DEVICE_SCENES,
  MOCKUP_DEVICES,
  sceneCopy,
  sceneOf,
  flipped,
  cleanMockupLook,
  MOCKUP_LOOKS,
  type MockupLook,
  withBox,
  type ImageCrop,
  type ImageElement,
  type DeviceScene,
  type MockupItem,
  type AnimKind,
  type CardStyle,
  type ElementAnim,
  type ImageFx,
  type ShapeElement,
  type ShapeKind,
  type ElementBox,
  LINEART_NAMES,
  type DeckElement,
  type WidgetElement,
  type IconName,
  type LineArtName,
  type MockupFrame,
  type TextElement,
  type TextStyle,
  TEXT_SHADOWS,
  type QrCode,
  isPageElement,
  logoImage,
  luminance,
  presetHtml,
  presetWidget,
  WIDGET_PRESETS,
  type WidgetLook,
  type WidgetPresetKind,
} from '@pm-deck/shared';
import { FontSelect } from '@/components/controls';
import { cls } from './elements';
import { LINEART_LABELS } from './LineArt';
import { qrDataUrl } from '@/lib/qr';
import { ChartControls, EmbedControls, TableControls } from './DataControls';
import { DEFAULT_CROP, MAX_ZOOM, cleanCrop } from './CropOverlay';
import type { BackgroundActions, EditActions } from './SlideView';
import type { InsertKind } from './insert';
import { api } from '@/lib/api';
import { prepareImage } from '@/lib/images';
import { useMockupLibrary } from '@/lib/mockups';
import { Mockup } from './Mockup';
import { StockPhotoDialog } from './StockPhotos';
import { LogoPicker } from '@/components/logos/LogoPicker';
import { removeBackgroundOf, type CutProgress as CutPhaseInfo } from '@/lib/bgRemove';
import { REVEAL_MS } from './CutProgress';
import { notify } from '@/lib/dialog';

type CutPhase = CutPhaseInfo['phase'];

/**
 * A photo mockup with several screens (a laptop and a phone): the picture for each one. Screen 1 is the picture
 * itself (Upload / Photos above); the others have their own, or repeat screen 1's.
 */
function ScreenPictures({ el, onChange }: { el: Extract<DeckElement, { kind: 'image' }>; onChange: (el: DeckElement) => void }) {
  const scene = sceneOf(el.frame, el.mockup);
  const more = scene?.more ?? [];
  const fileRef = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [photosFor, setPhotosFor] = useState<number | null>(null);
  if (!scene || !more.length) return null;
  const name = (d: string) => MOCKUP_DEVICES.find((x) => x.value === d)?.label ?? 'Screen';
  /** Set screen i+2's picture (index into `el.screens`); null = repeat screen 1. */
  const setPic = (i: number, pic: { src: string; alt?: string } | null) => {
    const list = Array.from({ length: more.length }, (_, k) => el.screens?.[k] ?? { src: '' });
    list[i] = pic ?? { src: '' };
    const keep = list.some((p) => p.src);
    const next = { ...el };
    if (keep) next.screens = list.map((p) => (p.alt ? { src: p.src, alt: p.alt } : { src: p.src }));
    else delete next.screens;
    onChange(next);
  };
  const upload = async (i: number, f: File | undefined) => {
    if (!f) return;
    setBusy(i);
    try {
      const dataUrl = await prepareImage(f);
      let src = dataUrl;
      try {
        src = (await api.uploadImage(dataUrl)).url;
      } catch {
        /* no storage: inline, moved to storage on save */
      }
      setPic(i, { src, alt: el.alt });
    } finally {
      setBusy(null);
    }
  };
  return (
    <Pop
      icon={<MonitorSmartphone size={14} />}
      label={`Screens · ${more.length + 1}`}
      name="Screens"
      title="This mockup has several screens: pick the picture for each"
      className="screens-pop"
    >
      <div className="screens-list">
        <div className="screens-row">
          <span className="screens-thumb" style={el.src ? { backgroundImage: `url("${el.src}")` } : undefined} />
          <span className="screens-name">
            <span><b>1</b> {name(scene.device)}</span>
            <small>The picture itself: Upload or Photos in the bar</small>
          </span>
        </div>
        {more.map((sc, i) => {
          const own = el.screens?.[i]?.src;
          const shown = own || el.src;
          return (
            <div key={i} className="screens-row">
              <span className={cls('screens-thumb', !own && 'is-same')} style={shown ? { backgroundImage: `url("${shown}")` } : undefined} />
              <span className="screens-name">
                <span><b>{i + 2}</b> {name(sc.device)}</span>
                <small>{own ? 'Its own picture' : 'Same as screen 1'}</small>
              </span>
              <span className="screens-acts">
                <button
                  type="button"
                  className="tool-btn"
                  disabled={busy !== null}
                  onClick={() => {
                    setTarget(i);
                    fileRef.current?.click();
                  }}
                  title={`Upload a picture for screen ${i + 2}`}
                >
                  {busy === i ? <Loader2 size={13} className="spin" /> : <ImageUp size={13} />}
                </button>
                <button type="button" className="tool-btn" onClick={() => setPhotosFor(i)} title={`A free photo for screen ${i + 2}`}>
                  <Camera size={13} />
                </button>
                {own && (
                  <button type="button" className="tool-btn" onClick={() => setPic(i, null)} title="Show screen 1’s picture here again">
                    <Trash2 size={13} />
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
      <p className="screens-hint">Tip: drop a picture straight onto a screen on the slide.</p>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          if (target !== null) void upload(target, e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {photosFor !== null && (
        <StockPhotoDialog onClose={() => setPhotosFor(null)} onPick={(p) => setPic(photosFor, { src: p.src, alt: p.alt })} />
      )}
    </Pop>
  );
}

/** A button that opens a small panel under the edit bar; closes on a click elsewhere. */
/**
 * Pop-ups drawn open, as titled groups: the right panel's "Selected" section uses the same controls as the bar,
 * laid out in place instead of behind buttons.
 */
export const PopInline = createContext(false);

/** A tool group shown open in the right panel (PopInline). */
function InlineGroup({ icon, name, className, children }: { icon: React.ReactNode; name: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cls('sel-group', className)}>
      <div className="sel-group-title">
        {icon}
        <span>{name}</span>
      </div>
      <div className="box-controls pop-panel">{children}</div>
    </div>
  );
}

export function Pop({
  label,
  name,
  icon,
  on,
  title,
  children,
  className,
}: {
  label?: string;
  /** Heading when drawn open in the right panel (default: the label). */
  name?: string;
  icon: React.ReactNode;
  on?: boolean;
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  const inline = useContext(PopInline);
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);
  if (inline) {
    return (
      <InlineGroup icon={icon} name={name ?? label ?? title} className={className}>
        {children}
      </InlineGroup>
    );
  }
  return (
    <details className={cls('box-pop', className)} ref={ref}>
      <summary className={cls('tool-btn', on && 'on')} title={title}>
        {icon}
        {label && ` ${label}`}
      </summary>
      <div className="box-controls pop-panel">{children}</div>
    </details>
  );
}

/** The 3×3 focus points of the Position pop-up: which part of the picture shows. */
const FOCUS_POINTS: [string, number, number][] = [
  ['Top left', 0, 0],
  ['Top', 0.5, 0],
  ['Top right', 1, 0],
  ['Left', 0, 0.5],
  ['Center', 0.5, 0.5],
  ['Right', 1, 0.5],
  ['Bottom left', 0, 1],
  ['Bottom', 0.5, 1],
  ['Bottom right', 1, 1],
];
const ZOOM_STEPS = [1, 1.25, 1.5, 2, 3, 4];

/** Crop mode in the edit bar: zoom (slider, ± buttons, exact %), the picture's position (X / Y %, 9 points), reset. */
function CropControls({ el, onChange, onDone }: { el: ImageElement; onChange: (el: ImageElement) => void; onDone: () => void }) {
  const c = el.crop ?? DEFAULT_CROP;
  const set = (next: Partial<ImageCrop>) => onChange({ ...el, crop: cleanCrop({ ...c, ...next }) });
  const pct = (v: number) => Math.round(v * 1000) / 10;
  const num = (v: string, fallback: number) => (v.trim() === '' || !Number.isFinite(Number(v)) ? fallback : Number(v));
  return (
    <div className="editbar-controls crop-controls">
      <span className="crop-hint">Drag · corners or scroll zoom · arrows nudge</span>
      <span className="crop-zoom" title="Zoom (+ / −, Shift for bigger steps)">
        <button type="button" className="tog" onClick={() => set({ zoom: c.zoom - 0.05 })} disabled={c.zoom <= 1} aria-label="Zoom out">
          <ZoomOut size={14} />
        </button>
        <input
          type="range"
          className="ui-range"
          min={1}
          max={MAX_ZOOM}
          step={0.001}
          style={{ '--f': (c.zoom - 1) / (MAX_ZOOM - 1) } as CSSProperties}
          value={c.zoom}
          onChange={(e) => set({ zoom: Number(e.target.value) })}
          aria-label="Zoom"
        />
        <button type="button" className="tog" onClick={() => set({ zoom: c.zoom + 0.05 })} disabled={c.zoom >= MAX_ZOOM} aria-label="Zoom in">
          <ZoomIn size={14} />
        </button>
        <label className="num-field crop-num">
          <input
            type="number"
            min={100}
            max={MAX_ZOOM * 100}
            step={1}
            value={pct(c.zoom)}
            onChange={(e) => set({ zoom: num(e.target.value, c.zoom * 100) / 100 })}
            aria-label="Zoom, percent"
          />
          <span>%</span>
        </label>
      </span>
      <label className="num-field crop-num" title="Which part shows across: 0 = the left edge, 100 = the right edge (← → nudge)">
        <b>X</b>
        <input
          type="number"
          min={0}
          max={100}
          step={0.5}
          value={pct(c.x)}
          onChange={(e) => set({ x: num(e.target.value, c.x * 100) / 100 })}
          aria-label="Position across, percent"
        />
      </label>
      <label className="num-field crop-num" title="Which part shows down: 0 = the top, 100 = the bottom (↑ ↓ nudge)">
        <b>Y</b>
        <input
          type="number"
          min={0}
          max={100}
          step={0.5}
          value={pct(c.y)}
          onChange={(e) => set({ y: num(e.target.value, c.y * 100) / 100 })}
          aria-label="Position down, percent"
        />
      </label>
      <Pop icon={<Crosshair size={14} />} label="Position" title="Snap to a part of the picture, or a zoom step" className="crop-pop">
        <div className="pop-label">Show</div>
        <div className="crop-points">
          {FOCUS_POINTS.map(([label, x, y]) => (
            <button
              key={label}
              type="button"
              className={cls(Math.abs(c.x - x) < 0.005 && Math.abs(c.y - y) < 0.005 && 'on')}
              onClick={() => set({ x, y })}
              title={label}
              aria-label={label}
            >
              <i />
            </button>
          ))}
        </div>
        <div className="pop-label">Zoom</div>
        <div className="crop-steps">
          {ZOOM_STEPS.map((z) => (
            <button key={z} type="button" className={cls('tog', Math.abs(c.zoom - z) < 0.005 && 'on')} onClick={() => set({ zoom: z })}>
              {z * 100}%
            </button>
          ))}
        </div>
      </Pop>
      {el.crop && (
        <button type="button" className="tool-btn" onClick={() => onChange({ ...el, crop: undefined })} title="Show the picture as the layout places it (0)">
          <RotateCcw size={14} /> Reset
        </button>
      )}
      <button type="button" className="tool-btn on" onClick={onDone} title="Finish cropping (Enter)">
        <Check size={14} /> Done
      </button>
    </div>
  );
}

const FRAME_SHAPES: { label: string; ratio?: number }[] = [
  { label: 'Photo' },
  { label: '16:9', ratio: 16 / 9 },
  { label: '3:2', ratio: 3 / 2 },
  { label: '4:3', ratio: 4 / 3 },
  { label: '1:1', ratio: 1 },
  { label: '4:5', ratio: 4 / 5 },
  { label: '9:16', ratio: 9 / 16 },
];

/** How a photo mockup sits on the slide: ready-made looks, edge fade, frame shape, zoom, focus, photo brightness. */
function MockupLookControls({ el, onChange }: { el: ImageElement; onChange: (el: DeckElement) => void }) {
  const look = el.mockupLook ?? {};
  const set = (patch: Partial<MockupLook> | null, replace = false) => {
    const next = cleanMockupLook(patch === null ? undefined : replace ? patch : { ...look, ...patch });
    const out = { ...el };
    if (next) out.mockupLook = next;
    else delete out.mockupLook;
    onChange(out);
  };
  const same = (a: MockupLook, b: MockupLook) => JSON.stringify(cleanMockupLook(a) ?? {}) === JSON.stringify(cleanMockupLook(b) ?? {});
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const fade = look.fade ?? 0;
  const moved = (look.zoom ?? 1) > 1.001 || look.ratio !== undefined;
  return (
    <Pop icon={<Blend size={14} />} label="Look" name="Mockup look" title="How the mockup sits on the slide: fade its edges, crop, zoom" on={!!el.mockupLook} className="mlook-pop">
      <div className="mlook-presets">
        {MOCKUP_LOOKS.map((p) => (
          <button key={p.id} type="button" className={cls('tog', same(look, p.look) && 'on')} onClick={() => set(p.id === 'plain' ? null : p.look, true)}>
            {p.label}
          </button>
        ))}
      </div>
      <Range label="Fade edges" value={fade} min={0} max={0.5} step={0.01} fmt={(v) => (v ? pct(v * 2) : 'Off')} onChange={(v) => set({ fade: v })} />
      {fade > 0 && (
        <div className="pop-row">
          <span>Fade</span>
          <div className="seg-mini">
            {(
              [
                ['sides', 'Sides'],
                ['edges', 'All edges'],
                ['round', 'Round'],
              ] as const
            ).map(([v, l]) => (
              <button key={v} type="button" className={cls((look.fadeShape ?? 'sides') === v && 'on')} onClick={() => set({ fadeShape: v })}>
                {l}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="pop-row">
        <span>Shape</span>
        <div className="seg-mini mlook-shapes">
          {FRAME_SHAPES.map((f) => (
            <button
              key={f.label}
              type="button"
              className={cls((f.ratio === undefined ? look.ratio === undefined : look.ratio !== undefined && Math.abs(look.ratio - f.ratio) < 1e-3) && 'on')}
              onClick={() => set({ ratio: f.ratio })}
              title={f.ratio === undefined ? 'The photo’s own shape' : `Crop the photo to ${f.label}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <Range label="Zoom" value={look.zoom ?? 1} min={1} max={3} step={0.01} fmt={(v) => `${v.toFixed(2)}×`} onChange={(v) => set({ zoom: v })} />
      {moved && (
        <>
          <Range label="Left – right" value={look.x ?? 0.5} min={0} max={1} step={0.01} fmt={pct} onChange={(v) => set({ x: v })} />
          <Range label="Up – down" value={look.y ?? 0.5} min={0} max={1} step={0.01} fmt={pct} onChange={(v) => set({ y: v })} />
        </>
      )}
      <Range label="Photo light" value={look.photo ?? 1} min={0.3} max={1.3} step={0.01} fmt={pct} onChange={(v) => set({ photo: v })} />
      {el.mockupLook && (
        <button type="button" className="tool-btn" onClick={() => set(null)}>
          Reset look
        </button>
      )}
    </Pop>
  );
}

/**
 * Mockup: the picture shown inside a device photo. A button with a panel of tiles, each showing this picture in
 * that mockup (built-in ones and the shared library, by device). A library mockup is copied onto the picture.
 */
export function MockupPicker({
  el,
  library,
  onPick,
  what = 'picture',
}: {
  /** What shows in the tiles and which mockup is on now (a picture, or a page's preview picture). */
  el: { frame: MockupFrame; mockup?: DeviceScene; src: string; crop?: ImageElement['crop']; mockupLook?: MockupLook };
  library: MockupItem[] | null;
  /** The device chosen, with the scene copy to keep on the element (undefined = none). */
  onPick: (frame: MockupFrame, mockup: DeviceScene | undefined) => void;
  what?: string;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);
  const choose = (frame: MockupFrame) => {
    const lib = library?.find((m) => `scene:${m.id}` === frame);
    onPick(frame, lib ? sceneCopy(lib) : el.mockup && frame === `scene:${el.mockup.id}` ? el.mockup : undefined);
    if (ref.current) ref.current.open = false;
  };
  const all: DeviceScene[] = [...DEVICE_SCENES, ...(library ?? [])];
  // The picture's own copy of a mockup that isn't in the list (deleted from the library, or from another account).
  if (el.mockup && el.frame === `scene:${el.mockup.id}` && !all.some((m) => m.id === el.mockup!.id)) all.push(el.mockup);
  const current = sceneOf(el.frame, el.mockup);
  const basic = ['browser', 'laptop', 'phone'].includes(el.frame);
  const name = current ? current.label : basic ? `${el.frame[0].toUpperCase()}${el.frame.slice(1)} (basic)` : 'None';
  const tile = (frame: MockupFrame, label: string, art: React.ReactNode, ratio = 4 / 3) => (
    <button
      key={frame}
      type="button"
      className={cls('mockup-tile', el.frame === frame && 'on')}
      onClick={() => choose(frame)}
      title={label}
    >
      <span className="mockup-tile-art mockup-fit" style={{ ['--r' as string]: ratio }}>
        {art}
      </span>
      <span className="mockup-tile-name">{label}</span>
    </button>
  );
  return (
    <details className="box-pop mockup-pop" ref={ref} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className={cls('tool-btn', el.frame !== 'none' && 'on')} title={`Show the ${what} in a device mockup`}>
        <MonitorSmartphone size={14} /> Mockup
        <span className="mockup-pop-current">{name}</span>
        <ChevronDown size={13} />
      </summary>
      {open && (
        <div className="box-controls pop-panel mockup-pop-panel">
          <div className="mockup-pop-grid">
            {tile(
              'none',
              'No mockup',
              <span className="mockup-tile-none">
                <ImageOff size={18} />
              </span>,
            )}
            {basic && tile(el.frame, name, <Mockup frame={el.frame} src={el.src} alt="" />)}
          </div>
          {MOCKUP_DEVICES.map(({ value: dev, label: devLabel }) => {
            const list = all.filter((m) => m.device === dev);
            return list.length ? (
              <section key={dev}>
                <h4>{devLabel}</h4>
                <div className="mockup-pop-grid">
                  {list.map((m) =>
                    tile(
                      `scene:${m.id}`,
                      m.label,
                      <Mockup frame={`scene:${m.id}`} scene={m} src={el.src} alt="" crop={el.crop} look={el.mockupLook} />,
                      el.mockupLook?.ratio ?? m.w / m.h,
                    ),
                  )}
                </div>
              </section>
            ) : null;
          })}
          <a className="mockup-pop-manage" href="/mockups" target="_blank" rel="noreferrer">
            {library === null ? 'Loading your mockups…' : library.length ? 'Manage mockups' : 'Add your own mockups'} →
          </a>
        </div>
      )}
    </details>
  );
}

/** Labelled slider row for pop panels. */
export function Range({
  label,
  value,
  min,
  max,
  step,
  fmt = (v) => String(v),
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  fmt?: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="pop-range">
      <span>{label}</span>
      <input
        type="range"
        className="ui-range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--f': (value - min) / (max - min) } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <em>{fmt(value)}</em>
    </label>
  );
}

const clean = <T extends object>(o: T): T | undefined => {
  const out = { ...o };
  (Object.keys(out) as (keyof T)[]).forEach((k) => out[k] === undefined && delete out[k]);
  return Object.keys(out).length ? out : undefined;
};

/** Letter spacing, line height and line length. */
function SpacingControls({ el, onChange }: { el: TextElement; onChange: (el: DeckElement) => void }) {
  const st = el.style ?? {};
  const set = (patch: Partial<TextStyle>) => onChange({ ...el, style: clean({ ...st, ...patch }) });
  const on = st.tracking !== undefined || st.leading !== undefined || st.measure !== undefined;
  return (
    <Pop icon={<Type size={14} />} label="Spacing" title="Letter spacing, line height, line length" on={on}>
      <Range
        label="Letters"
        value={st.tracking ?? 0}
        min={-0.06}
        max={0.4}
        step={0.01}
        fmt={(v) => `${Math.round(v * 100)}`}
        onChange={(v) => set({ tracking: Math.abs(v) < 0.005 ? undefined : v })}
      />
      <Range
        label="Lines"
        value={st.leading ?? 1.3}
        min={0.85}
        max={2.2}
        step={0.05}
        fmt={(v) => (st.leading === undefined ? 'auto' : v.toFixed(2))}
        onChange={(v) => set({ leading: v })}
      />
      <Range
        label="Length"
        value={st.measure ?? 100}
        min={12}
        max={100}
        step={1}
        fmt={(v) => (st.measure === undefined || v >= 100 ? 'auto' : `${v} ch`)}
        onChange={(v) => set({ measure: v >= 100 ? undefined : v })}
      />
      {on && (
        <button
          type="button"
          className="tool-btn"
          onClick={() => set({ tracking: undefined, leading: undefined, measure: undefined })}
        >
          <RotateCcw size={13} /> Reset spacing
        </button>
      )}
    </Pop>
  );
}

/** A QR code: its link and colors (the picture is redrawn from them). */
function QrControls({
  el,
  onChange,
}: {
  el: Extract<DeckElement, { kind: 'image' }>;
  onChange: (el: DeckElement) => void;
}) {
  const qr = el.qr!;
  const set = (patch: Partial<QrCode>) => {
    const next = { ...qr, ...patch };
    if (!next.url.trim()) return;
    onChange({ ...el, qr: next, src: qrDataUrl(next), crop: undefined });
  };
  const bg = qr.bg ?? '#ffffff';
  return (
    <div className="editbar-controls">
      <span className="chip">
        <QrCodeIcon size={14} /> QR code
      </span>
      <input
        className="field qr-url"
        placeholder="https://… link the code opens"
        defaultValue={qr.url}
        key={qr.url}
        onBlur={(e) => e.target.value.trim() !== qr.url && set({ url: e.target.value.trim() })}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <label className="swatch on" title="Dots color">
        <input type="color" value={qr.fg ?? '#111114'} onChange={(e) => set({ fg: e.target.value })} />
        <span style={{ background: qr.fg ?? '#111114' }} />
      </label>
      <div className="seg-mini">
        <button type="button" className={cls(bg === '#ffffff' && 'on')} onClick={() => set({ bg: undefined })}>
          White
        </button>
        <button type="button" className={cls(bg === 'transparent' && 'on')} onClick={() => set({ bg: 'transparent' })}>
          No background
        </button>
      </div>
      <label className={cls('swatch', bg !== '#ffffff' && bg !== 'transparent' && 'on')} title="Background color">
        <input type="color" value={bg.startsWith('#') ? bg : '#ffffff'} onChange={(e) => set({ bg: e.target.value })} />
        <span style={{ background: bg.startsWith('#') && bg !== '#ffffff' ? bg : 'conic-gradient(#f43f5e,#f59e0b,#22c55e,#3b82f6,#a855f7,#f43f5e)' }} />
      </label>
    </div>
  );
}

/** A color for a text effect: automatic, the slide's accent / text color, or picked. */
export function EffectColor({
  label,
  value,
  onChange,
  auto = 'Auto',
}: {
  label: string;
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  auto?: string;
}) {
  const v = value ?? '';
  const custom = v.startsWith('#') || v.startsWith('rgb');
  const choices = [
    { value: '', label: auto },
    { value: 'accent', label: 'Accent' },
    { value: 'fg', label: 'Text' },
  ];
  return (
    <div className="pop-row">
      <span>{label}</span>
      <div className="seg-mini">
        {choices.map((c) => (
          <button
            key={c.label}
            type="button"
            className={cls(!custom && v === c.value && 'on')}
            onClick={() => onChange(c.value || undefined)}
          >
            {c.label}
          </button>
        ))}
      </div>
      <label className={cls('swatch', custom && 'on')} title={`${label}: pick a color`}>
        <input type="color" value={custom && v.startsWith('#') ? v : '#000000'} onChange={(e) => onChange(e.target.value)} />
        <span style={{ background: custom ? v : 'conic-gradient(#f43f5e,#f59e0b,#22c55e,#3b82f6,#a855f7,#f43f5e)' }} />
      </label>
    </div>
  );
}

/** Shadow / glow, outline (or hollow letters) and a highlight box behind the text. */
function TextEffects({ el, path, onChange }: { el: TextElement; path?: string | null; onChange: (el: DeckElement) => void }) {
  const st = el.style ?? {};
  const set = (patch: Partial<TextStyle>) => onChange({ ...el, style: clean({ ...st, ...patch }) });
  const on = !!(st.shadow || st.outline || st.highlight);
  // A template may outline the text itself (the section divider's "Outline" number): read it off the page, so the
  // controls start from what shows and a change takes it over as the text's own outline.
  const [tmpl, setTmpl] = useState<{ em: number; hollow: boolean } | null>(null);
  useEffect(() => {
    if (st.outline || !path) return setTmpl(null);
    const node = document.querySelector<HTMLElement>(`.stage-frame .slide [data-path="${CSS.escape(path)}"]`);
    if (!node) return setTmpl(null);
    const cs = getComputedStyle(node);
    const w = parseFloat(cs.getPropertyValue('-webkit-text-stroke-width')) || 0;
    const size = parseFloat(cs.fontSize) || 0;
    if (w <= 0 || !size) return setTmpl(null);
    const clear = (c: string) => c === 'transparent' || /rgba\(.*,\s*0\)$/.test(c);
    setTmpl({ em: Math.min(0.08, Math.round((w / size) * 1000) / 1000), hollow: clear(cs.color) || clear(cs.getPropertyValue('-webkit-text-fill-color')) });
  }, [path, st.outline, el]);
  const outlineW = st.outline ?? tmpl?.em ?? 0;
  const hollow = st.outline ? !!st.hollow : !!tmpl?.hollow;
  /** Take the template's outline over as the text's own, then apply the change. */
  const setOutline = (patch: Partial<TextStyle>) =>
    set({ outline: st.outline ?? tmpl?.em, hollow: st.outline ? st.hollow : tmpl?.hollow || undefined, ...patch });
  return (
    <Pop icon={<Sparkle size={14} />} label="Effects" title="Shadow, glow, outline and highlight" on={on} className="fx-pop">
      <div className="pop-title">Shadow</div>
      <div className="fx-shadows" role="radiogroup" aria-label="Shadow">
        <button
          type="button"
          role="radio"
          aria-checked={!st.shadow}
          className={cls(!st.shadow && 'on')}
          onClick={() => set({ shadow: undefined, shadowColor: undefined })}
        >
          <span className="fx-sample">Aa</span>
          None
        </button>
        {TEXT_SHADOWS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={st.shadow === s.id}
            className={cls(st.shadow === s.id && 'on', 'fx-' + s.id)}
            onClick={() => set({ shadow: s.id })}
          >
            <span className="fx-sample">Aa</span>
            {s.label}
          </button>
        ))}
      </div>
      {st.shadow && (
        <EffectColor label="Color" value={st.shadowColor} onChange={(shadowColor) => set({ shadowColor })} />
      )}
      <div className="pop-sep" />
      <div className="pop-title">Outline &amp; highlight</div>
      {tmpl && !st.outline && (
        <p className="pop-note">Outlined by the slide's layout. Change it here to style it yourself, or pick Solid / Accent under Layout in the slide panel.</p>
      )}
      <Range
        label="Outline"
        value={outlineW}
        min={0}
        max={0.08}
        step={0.001}
        fmt={(v) => (v ? `${Math.round(v * 1000) / 10}` : 'off')}
        onChange={(v) =>
          v
            ? setOutline({ outline: v })
            : set({ outline: undefined, hollow: undefined, outlineColor: undefined })
        }
      />
      {!!outlineW && (
        <>
          <EffectColor label="Color" value={st.outlineColor} onChange={(outlineColor) => setOutline({ outlineColor })} />
          <label className="pop-check">
            <input
              type="checkbox"
              checked={hollow}
              onChange={(e) =>
                setOutline({
                  hollow: e.target.checked || undefined,
                  // The template's hollow number has no fill of its own: give it the text color when filled.
                  ...(!e.target.checked && tmpl?.hollow && !st.color ? { color: 'var(--fg)' } : {}),
                })
              }
            />
            Hollow letters (outline only)
          </label>
        </>
      )}
      <EffectColor
        label="Highlight"
        value={st.highlight}
        onChange={(highlight) => set({ highlight })}
        auto="None"
      />
      {on && (
        <button
          type="button"
          className="tool-btn fx-reset"
          onClick={() =>
            set({
              shadow: undefined,
              shadowColor: undefined,
              outline: undefined,
              outlineColor: undefined,
              hollow: undefined,
              highlight: undefined,
            })
          }
        >
          <RotateCcw size={13} /> Remove effects
        </button>
      )}
    </Pop>
  );
}

/** Grayscale, brightness, contrast, blur, tint, corners and shadow for a picture. */
function ImageAdjust({
  el,
  onChange,
}: {
  el: Extract<DeckElement, { kind: 'image' }>;
  onChange: (el: DeckElement) => void;
}) {
  const fx = el.fx ?? {};
  const set = (patch: Partial<ImageFx>) => {
    const next = clean({ ...fx, ...patch });
    const out = { ...el };
    if (next) out.fx = next;
    else delete out.fx;
    onChange(out);
  };
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <Pop icon={<SlidersHorizontal size={14} />} label="Adjust" title="Adjust the picture" on={!!el.fx}>
      <Range
        label="Grayscale"
        value={fx.gray ?? 0}
        min={0}
        max={1}
        step={0.05}
        fmt={pct}
        onChange={(v) => set({ gray: v || undefined })}
      />
      <Range
        label="Brightness"
        value={fx.bright ?? 1}
        min={0.4}
        max={1.6}
        step={0.05}
        fmt={pct}
        onChange={(v) => set({ bright: Math.abs(v - 1) < 0.01 ? undefined : v })}
      />
      <Range
        label="Contrast"
        value={fx.contrast ?? 1}
        min={0.5}
        max={1.6}
        step={0.05}
        fmt={pct}
        onChange={(v) => set({ contrast: Math.abs(v - 1) < 0.01 ? undefined : v })}
      />
      <Range
        label="Blur"
        value={fx.blur ?? 0}
        min={0}
        max={2}
        step={0.05}
        fmt={(v) => v.toFixed(2)}
        onChange={(v) => set({ blur: v || undefined })}
      />
      <div className="pop-row">
        <span>Tint</span>
        <label className={cls('swatch', fx.tint && 'on')} title="Tint color">
          <input
            type="color"
            value={fx.tint ?? '#000000'}
            onChange={(e) => set({ tint: e.target.value, tintAlpha: fx.tintAlpha ?? 0.35 })}
          />
          <span style={{ background: fx.tint ?? 'conic-gradient(#f43f5e,#f59e0b,#22c55e,#3b82f6,#a855f7,#f43f5e)' }} />
        </label>
        <input
          type="range"
          className="ui-range"
          min={0}
          max={0.9}
          step={0.05}
          value={fx.tintAlpha ?? 0}
          style={{ '--f': (fx.tintAlpha ?? 0) / 0.9 } as CSSProperties}
          onChange={(e) => set({ tint: fx.tint ?? '#000000', tintAlpha: Number(e.target.value) || undefined })}
          aria-label="Tint strength"
        />
      </div>
      <Range
        label="Corners"
        value={fx.radius ?? 0}
        min={0}
        max={6}
        step={0.1}
        fmt={(v) => v.toFixed(1)}
        onChange={(v) => set({ radius: v || undefined })}
      />
      <label className="pop-check">
        <input type="checkbox" checked={!!fx.shadow} onChange={(e) => set({ shadow: e.target.checked || undefined })} />{' '}
        Shadow
      </label>
      {el.fx && (
        <button
          type="button"
          className="tool-btn"
          onClick={() =>
            set({
              gray: undefined,
              bright: undefined,
              contrast: undefined,
              blur: undefined,
              tint: undefined,
              tintAlpha: undefined,
              radius: undefined,
              shadow: undefined,
            })
          }
        >
          <RotateCcw size={13} /> Reset
        </button>
      )}
    </Pop>
  );
}

const COLOR_CHOICES: { value: string; label: string }[] = [
  { value: 'accent', label: 'Accent' },
  { value: 'fg', label: 'Text color' },
  { value: '', label: 'None' },
];

/** A color that can follow the slide (accent / text color), be none, or be picked. */
function ColorPick({
  label,
  value,
  onChange,
  allowNone = true,
}: {
  label: string;
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  allowNone?: boolean;
}) {
  const v = value ?? '';
  const custom = v.startsWith('#');
  return (
    <div className="pop-row">
      <span>{label}</span>
      <div className="seg-mini">
        {COLOR_CHOICES.filter((c) => allowNone || c.value).map((c) => (
          <button
            key={c.label}
            type="button"
            className={cls(!custom && v === c.value && 'on')}
            onClick={() => onChange(c.value || undefined)}
          >
            {c.label}
          </button>
        ))}
      </div>
      <label className={cls('swatch', custom && 'on')} title={`${label}: pick a color`}>
        <input type="color" value={custom ? v : '#3b82f6'} onChange={(e) => onChange(e.target.value)} />
        <span style={{ background: custom ? v : 'conic-gradient(#f43f5e,#f59e0b,#22c55e,#3b82f6,#a855f7,#f43f5e)' }} />
      </label>
    </div>
  );
}

const SHAPE_LABEL: Record<ShapeKind, string> = {
  rect: 'Rectangle',
  circle: 'Circle',
  pill: 'Pill',
  line: 'Line',
  arch: 'Arch',
  leaf: 'Leaf',
  blob: 'Blob',
  triangle: 'Triangle',
  rtriangle: 'Right triangle',
  diamond: 'Diamond',
  pentagon: 'Pentagon',
  hexagon: 'Hexagon',
  octagon: 'Octagon',
  star: 'Star',
  burst: 'Burst',
  arrow: 'Arrow',
  chevron: 'Chevron',
  plus: 'Plus',
  parallelogram: 'Slant',
  bubble: 'Speech bubble',
};

/** A small drawing of a shape, for pickers. */
function ShapeGlyph({ kind }: { kind: ShapeKind }) {
  const pts = SHAPE_POINTS[kind];
  return (
    <svg className="shape-glyph" viewBox="0 0 24 24" aria-hidden>
      {pts ? (
        <polygon points={pts.map(([x, y]) => `${2 + x * 0.2},${2 + y * 0.2}`).join(' ')} />
      ) : kind === 'circle' ? (
        <circle cx="12" cy="12" r="10" />
      ) : kind === 'pill' ? (
        <rect x="1" y="7" width="22" height="10" rx="5" />
      ) : kind === 'line' ? (
        <rect x="1" y="11" width="22" height="2" rx="1" />
      ) : kind === 'arch' ? (
        <path d="M3 22V11a9 9 0 0 1 18 0v11z" />
      ) : kind === 'leaf' ? (
        <path d="M3 21C3 9 9 3 21 3c0 12-6 18-18 18z" />
      ) : kind === 'blob' ? (
        <path d="M11 2c5 0 11 3 11 9s-4 11-10 11S2 18 2 12 6 2 11 2z" />
      ) : (
        <rect x="2" y="3" width="20" height="18" rx="2" />
      )}
    </svg>
  );
}

/** Grid of every shape; clicking one picks it. */
function ShapeGrid({ value, onPick }: { value?: ShapeKind; onPick: (k: ShapeKind) => void }) {
  return (
    <div className="shape-grid">
      {SHAPE_KINDS.map((k) => (
        <button
          key={k}
          type="button"
          className={cls('shape-tile', value === k && 'on')}
          onClick={(e) => {
            (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
            onPick(k);
          }}
          title={SHAPE_LABEL[k]}
          aria-label={SHAPE_LABEL[k]}
        >
          <ShapeGlyph kind={k} />
        </button>
      ))}
    </div>
  );
}

/** The slide's background scene, selected: its size, where it sits (drag on the slide) and its color. */
function BackgroundControls({ bg, brand }: { bg: BackgroundActions; brand: string }) {
  const [lo, hi] = [0.3, 3];
  // Log scale, so 100% sits near the middle of the slider.
  const f = (Math.log(bg.zoom) - Math.log(lo)) / (Math.log(hi) - Math.log(lo));
  return (
    <div className="editbar-controls">
      <span className="crop-hint">
        <Move size={13} /> Drag to move · scroll to resize
      </span>
      <label className="num-field range" title="Scene size">
        <span>{Math.round(bg.zoom * 100)}%</span>
        <input
          type="range"
          className="ui-range"
          min={0}
          max={1}
          step={0.005}
          value={f}
          style={{ '--f': f } as CSSProperties}
          onChange={(e) =>
            bg.setZoom(
              Math.round(Math.exp(Math.log(lo) + Number(e.target.value) * (Math.log(hi) - Math.log(lo))) * 100) / 100,
            )
          }
          aria-label="Scene size"
        />
      </label>
      {bg.moved && (
        <button
          type="button"
          className="tool-btn"
          onClick={bg.reset}
          title="Put the scene back in the middle, at its size"
        >
          <RotateCcw size={14} /> Reset
        </button>
      )}
      <span className="seg-mini" role="group" aria-label="Scene color">
        <button
          type="button"
          className={cls(!bg.color && 'on')}
          onClick={() => bg.setColor(undefined)}
          title="Colors from the slide's accent"
        >
          Auto
        </button>
        <button
          type="button"
          className={cls(bg.color === brand && 'on')}
          onClick={() => bg.setColor(brand)}
          title="Client brand color"
        >
          Brand
        </button>
      </span>
      <label className={cls('swatch', bg.color && bg.color !== brand && 'on')} title="Pick the scene color">
        <input
          type="color"
          value={bg.color ?? brand}
          onChange={(e) => bg.setColor(e.target.value)}
          aria-label="Scene color"
        />
        <span style={{ background: bg.color ?? 'conic-gradient(#f43f5e,#f59e0b,#22c55e,#3b82f6,#a855f7,#f43f5e)' }} />
      </label>
    </div>
  );
}

function ShapeControls({
  el,
  onChange,
  onUnclip,
}: {
  el: ShapeElement;
  onChange: (el: DeckElement) => void;
  /** Take the clipped picture out of the shape, as its own picture. */
  onUnclip?: () => void;
}) {
  const set = (patch: Partial<ShapeElement>) => onChange({ ...el, ...patch });
  const pic = el.image?.src ? el.image : undefined;
  const zoom = pic?.crop?.zoom ?? 1;
  return (
    <div className="editbar-controls">
      <Pop
        icon={<ShapeGlyph kind={el.shape} />}
        label={SHAPE_LABEL[el.shape]}
        title="Change the shape"
        className="shape-pop"
      >
        <ShapeGrid value={el.shape} onPick={(shape) => set({ shape })} />
      </Pop>
      {pic && (
        <>
          <label className="num-field range" title="Zoom the picture in the shape">
            <span>{Math.round(zoom * 100)}%</span>
            <input
              type="range"
              className="ui-range"
              min={1}
              max={3}
              step={0.01}
              value={zoom}
              style={{ '--f': (zoom - 1) / 2 } as CSSProperties}
              onChange={(e) =>
                set({
                  image: { ...pic, crop: { x: pic.crop?.x ?? 0.5, y: pic.crop?.y ?? 0.5, zoom: Number(e.target.value) } },
                })
              }
              aria-label="Picture zoom"
            />
          </label>
          <span className="seg-mini" role="group" aria-label="Picture focus">
            {(
              [
                ['Left', 0, 0.5],
                ['Center', 0.5, 0.5],
                ['Right', 1, 0.5],
                ['Top', 0.5, 0],
                ['Bottom', 0.5, 1],
              ] as const
            ).map(([label, x, y]) => (
              <button
                key={label}
                type="button"
                className={cls((pic.crop?.x ?? 0.5) === x && (pic.crop?.y ?? 0.5) === y && 'on')}
                onClick={() => set({ image: { ...pic, crop: { zoom, x, y } } })}
                title={`Show the ${label.toLowerCase()} of the picture`}
              >
                {label}
              </button>
            ))}
          </span>
          {onUnclip && (
            <button type="button" className="tool-btn" onClick={onUnclip} title="Take the picture out of the shape">
              <ImageIcon size={14} /> Take out
            </button>
          )}
          <button
            type="button"
            className="tool-btn"
            onClick={() => set({ image: undefined })}
            title="Remove the picture from the shape"
          >
            <Trash2 size={14} />
          </button>
        </>
      )}
      <Pop icon={<Paintbrush size={14} />} label="Color" title="Fill and outline" on>
        <ColorPick label="Fill" value={el.fill} onChange={(v) => set({ fill: v ?? '' })} />
        <ColorPick
          label="Outline"
          value={el.stroke}
          onChange={(v) => set({ stroke: v, strokeW: v ? (el.strokeW ?? 2) : undefined })}
        />
        {el.stroke && (
          <Range
            label="Outline"
            value={el.strokeW ?? 2}
            min={1}
            max={12}
            step={1}
            fmt={(v) => `${v}px`}
            onChange={(v) => set({ strokeW: v })}
          />
        )}
        {el.shape === 'rect' && (
          <Range
            label="Corners"
            value={el.radius ?? 0}
            min={0}
            max={6}
            step={0.1}
            fmt={(v) => v.toFixed(1)}
            onChange={(v) => set({ radius: v || undefined })}
          />
        )}
      </Pop>
    </div>
  );
}

const ANIM_LABEL: Record<AnimKind, string> = {
  fade: 'Fade',
  rise: 'Rise',
  drop: 'Drop',
  zoom: 'Zoom',
  left: 'From left',
  right: 'From right',
  blur: 'Focus',
};

/** How the element comes in while presenting: kind, with the slide or on a click, delay, speed. */
function AnimateControls({
  el,
  onChange,
  nextStep,
}: {
  el: DeckElement;
  onChange: (el: DeckElement) => void;
  nextStep: number;
}) {
  const a = el.anim;
  const set = (next: ElementAnim | undefined) => {
    const out = { ...el };
    if (next) out.anim = clean(next) as ElementAnim;
    else delete out.anim;
    onChange(out);
  };
  const preview = () => {
    const node = document.querySelector<HTMLElement>('.stage .is-selected');
    if (!node || !a) return;
    node.classList.remove('anim-preview', ...ANIM_KINDS.map((k) => `anim-${k}`));
    void node.offsetWidth;
    node.classList.add('anim-preview', `anim-${a.kind}`);
    setTimeout(
      () => node.classList.remove('anim-preview', `anim-${a.kind}`),
      ((a.duration ?? 0.7) + (a.delay ?? 0)) * 1000 + 100,
    );
  };
  return (
    <Pop
      icon={<Film size={14} />}
      label={a ? (a.step ? `Click ${a.step}` : 'Animated') : 'Animate'}
      name="Animate"
      title="Animation while presenting"
      on={!!a}
    >
      <div className="anim-kinds">
        <button type="button" className={cls(!a && 'on')} onClick={() => set(undefined)}>
          None
        </button>
        {ANIM_KINDS.map((k) => (
          <button key={k} type="button" className={cls(a?.kind === k && 'on')} onClick={() => set({ ...a, kind: k })}>
            {ANIM_LABEL[k]}
          </button>
        ))}
      </div>
      {a && (
        <>
          <div className="pop-row">
            <span>Starts</span>
            <div className="seg-mini">
              <button type="button" className={cls(!a.step && 'on')} onClick={() => set({ ...a, step: undefined })}>
                With the slide
              </button>
              <button
                type="button"
                className={cls(!!a.step && 'on')}
                onClick={() => set({ ...a, step: a.step || nextStep })}
              >
                On click
              </button>
            </div>
          </div>
          {!!a.step && (
            <Range
              label="Click no."
              value={a.step}
              min={1}
              max={Math.max(nextStep, a.step)}
              step={1}
              onChange={(v) => set({ ...a, step: v })}
            />
          )}
          <Range
            label="Delay"
            value={a.delay ?? 0}
            min={0}
            max={3}
            step={0.1}
            fmt={(v) => `${v.toFixed(1)}s`}
            onChange={(v) => set({ ...a, delay: v || undefined })}
          />
          <Range
            label="Speed"
            value={a.duration ?? 0.7}
            min={0.2}
            max={2}
            step={0.1}
            fmt={(v) => `${v.toFixed(1)}s`}
            onChange={(v) => set({ ...a, duration: Math.abs(v - 0.7) < 0.01 ? undefined : v })}
          />
          <button type="button" className="tool-btn" onClick={preview}>
            <Film size={13} /> Preview
          </button>
        </>
      )}
    </Pop>
  );
}

/** Link, desktop / phone only, lock, and style copy / paste / apply-to-all. */
function MoreControls({
  el,
  onChange,
  actions,
}: {
  el: DeckElement;
  onChange: (el: DeckElement) => void;
  actions: EditActions;
}) {
  const link = el.link ?? '';
  const internal = link.startsWith('#slide:');
  const setField = <K extends 'link' | 'show'>(k: K, v: DeckElement[K] | undefined) => {
    const out = { ...el };
    if (v === undefined || v === '') delete out[k];
    else out[k] = v as DeckElement[K];
    onChange(out);
  };
  const roleName = el.kind === 'text' ? el.role : '';
  return (
    <Pop icon={<MoreHorizontal size={15} />} name="Link, show on, lock" title="Link, show on, lock, copy style" on={!!el.link || !!el.show}>
      <div className="pop-row">
        <span>
          <Link2 size={13} /> Link
        </span>
        <div className="seg-mini">
          <button type="button" className={cls(!link && 'on')} onClick={() => setField('link', undefined)}>
            None
          </button>
          <button
            type="button"
            className={cls(!!link && !internal && 'on')}
            onClick={() => (!link || internal ? setField('link', 'https://') : undefined)}
          >
            Website
          </button>
          <button
            type="button"
            className={cls(internal && 'on')}
            onClick={() => !internal && setField('link', `#slide:${actions.slideIds[0]?.id ?? ''}`)}
          >
            Slide
          </button>
        </div>
      </div>
      {link && !internal && (
        <input
          className="field"
          key={link}
          defaultValue={link}
          placeholder="https://…"
          aria-label="Link address"
          onBlur={(e) => {
            const v = e.target.value.trim();
            setField(
              'link',
              v && v !== 'https://' ? (/^(https?:|mailto:|tel:)/.test(v) ? v : `https://${v}`) : undefined,
            );
          }}
        />
      )}
      {internal && (
        <select
          className="field"
          value={link.slice(7)}
          onChange={(e) => setField('link', `#slide:${e.target.value}`)}
          aria-label="Slide to open"
        >
          {actions.slideIds.map((s) => (
            <option key={s.id} value={s.id}>
              {s.n}. {s.label}
            </option>
          ))}
        </select>
      )}
      <div className="pop-row">
        <span>Show on</span>
        <div className="seg-mini">
          <button type="button" className={cls(!el.show && 'on')} onClick={() => setField('show', undefined)}>
            All
          </button>
          <button
            type="button"
            className={cls(el.show === 'desktop' && 'on')}
            onClick={() => setField('show', 'desktop')}
          >
            Desktop
          </button>
          <button type="button" className={cls(el.show === 'phone' && 'on')} onClick={() => setField('show', 'phone')}>
            Phone
          </button>
        </div>
      </div>
      <div className="pop-row">
        <span>
          <Lock size={13} /> Lock
        </span>
        <div className="seg-mini">
          <button
            type="button"
            className={cls(!el.lock && 'on')}
            onClick={() => actions.setLock(undefined)}
            disabled={el.lock === 'admin' && !actions.isAdmin}
          >
            Off
          </button>
          <button
            type="button"
            className={cls(el.lock === 'pm' && 'on')}
            onClick={() => actions.setLock('pm')}
            disabled={el.lock === 'admin' && !actions.isAdmin}
          >
            Locked
          </button>
          {actions.isAdmin && (
            <button
              type="button"
              className={cls(el.lock === 'admin' && 'on')}
              onClick={() => actions.setLock('admin')}
              title="Only admins can change it"
            >
              Brand lock
            </button>
          )}
        </div>
      </div>
      <div className="pop-sep" />
      <div className="pop-actions">
        <button
          type="button"
          className="tool-btn"
          onClick={actions.copy}
          title="Copy (Ctrl+C), then paste on any slide"
        >
          <Copy size={13} /> Copy
        </button>
        <button type="button" className="tool-btn" onClick={actions.cut} title="Cut (Ctrl+X)">
          <Scissors size={13} /> Cut
        </button>
        {actions.paste && (
          <button type="button" className="tool-btn" onClick={actions.paste} title="Paste (Ctrl+V)">
            <ClipboardPaste size={13} /> Paste
          </button>
        )}
      </div>
      <div className="pop-actions">
        <button type="button" className="tool-btn" onClick={actions.copyStyle} title="Copy style (Ctrl+Alt+C)">
          <Copy size={13} /> Copy style
        </button>
        <button
          type="button"
          className="tool-btn"
          onClick={() => actions.pasteStyle?.()}
          disabled={!actions.pasteStyle}
          title="Paste style (Ctrl+Alt+V)"
        >
          <ClipboardPaste size={13} /> Paste style
        </button>
      </div>
      {el.kind === 'text' && (
        <div className="pop-actions">
          <button type="button" className="tool-btn" onClick={() => actions.applySlide?.()}>
            Same style for every “{roleName}” on this slide
          </button>
          {actions.applyDeck && (
            <button type="button" className="tool-btn" onClick={() => actions.applyDeck?.()}>
              … in the whole deck
            </button>
          )}
        </div>
      )}
    </Pop>
  );
}

const ITEM_NAMES: Record<string, string> = {
  cards: 'Card',
  items: 'Item',
  steps: 'Step',
  stats: 'Stat',
  cols: 'Column',
  children: 'Line',
  phases: 'Phase',
  refs: 'Reference',
  options: 'Option',
  points: 'Point',
  rows: 'Row',
  tags: 'Tag',
  sections: 'Section',
  logos: 'Logo',
  groups: 'Group',
};
const itemName = (array: string) => ITEM_NAMES[array.split('.').pop() ?? ''] ?? 'Item';

/** Duplicate / remove / reorder the card, step… the selection sits in; its own card look. */
function ItemControls({ actions }: { actions: EditActions }) {
  const [level, setLevel] = useState(0);
  const lv = actions.items[Math.min(level, actions.items.length - 1)];
  if (!lv) return null;
  const n = itemName(lv.array);
  const card = actions.card;
  const cs = card?.style ?? {};
  const setCs = (patch: Partial<CardStyle>) => actions.setCard(clean({ ...cs, ...patch }));
  return (
    <div className="editbar-controls item-controls">
      {actions.items.length > 1 ? (
        <select
          className="field"
          value={level}
          onChange={(e) => setLevel(Number(e.target.value))}
          aria-label="Which item"
        >
          {actions.items.map((x, i) => (
            <option key={x.path} value={i}>
              {itemName(x.array)} {x.index + 1} of {x.count}
            </option>
          ))}
        </select>
      ) : (
        <span className="item-label">
          {n} {lv.index + 1}/{lv.count}
        </span>
      )}
      <button
        type="button"
        className="tog"
        onClick={() => actions.item(level, 'up')}
        disabled={lv.index === 0}
        title={`Move ${n.toLowerCase()} earlier`}
      >
        <ArrowUp size={14} />
      </button>
      <button
        type="button"
        className="tog"
        onClick={() => actions.item(level, 'down')}
        disabled={lv.index >= lv.count - 1}
        title={`Move ${n.toLowerCase()} later`}
      >
        <ArrowDown size={14} />
      </button>
      <button
        type="button"
        className="tog"
        onClick={() => actions.item(level, 'duplicate')}
        title={`Duplicate ${n.toLowerCase()} (Ctrl+D)`}
      >
        <CopyPlus size={14} />
      </button>
      <button
        type="button"
        className="tog"
        onClick={() => actions.item(level, 'remove')}
        disabled={lv.count <= 1}
        title={lv.count <= 1 ? 'The last one stays' : `Remove ${n.toLowerCase()}`}
      >
        <Trash2 size={14} />
      </button>
      {card && level === actions.items.indexOf(actions.items.find((x) => card.path.startsWith(`${x.path}.`)) ?? lv) && (
        <Pop icon={<Paintbrush size={14} />} title="This card's look" on={!!card.style}>
          <ColorPick
            label="Background"
            value={cs.bg === 'none' ? '' : cs.bg}
            onChange={(v) => setCs({ bg: v === undefined ? undefined : v })}
          />
          <ColorPick label="Edge" value={cs.edge} onChange={(v) => setCs({ edge: v })} />
          <div className="pop-row">
            <span>Border</span>
            <div className="seg-mini">
              {(['line', 'none', 'accent'] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  className={cls((cs.border ?? 'line') === b && 'on')}
                  onClick={() => setCs({ border: b === 'line' ? undefined : b })}
                >
                  {b === 'line' ? 'Line' : b === 'none' ? 'None' : 'Accent'}
                </button>
              ))}
            </div>
          </div>
          {card.style && (
            <button type="button" className="tool-btn" onClick={() => actions.setCard(undefined)}>
              <RotateCcw size={13} /> Like the other cards
            </button>
          )}
        </Pop>
      )}
    </div>
  );
}

const LAYER_ICON: Record<string, React.ReactNode> = {
  text: <Type size={13} />,
  image: <ImageIcon size={13} />,
  shape: <Square size={13} />,
  icon: <Sparkle size={13} />,
  button: <MousePointerClick size={13} />,
};

/** Every element on the slide, front first: select, reorder, switch off, lock. */
function LayersPop({ actions, selected }: { actions: EditActions; selected: string | null }) {
  const sel = new Set([selected, ...actions.multi].filter(Boolean) as string[]);
  // Drag a row to restack: `over` = the row it would land on, `after` = below it (further back).
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<{ path: string; after: boolean } | null>(null);
  const drop = () => {
    if (drag && over && over.path !== drag) {
      const order = actions.layers.map((l) => l.path).filter((p) => p !== drag);
      const at = order.indexOf(over.path) + (over.after ? 1 : 0);
      order.splice(at, 0, drag);
      actions.layerOrder(order);
    }
    setDrag(null);
    setOver(null);
  };
  return (
    <Pop icon={<Layers size={14} />} label="Layers" title="Every element on the slide: select, reorder, hide, lock" className="layers-pop">
      <div className="layers-head">
        <strong>Layers</strong>
        <span className="layers-count">{actions.layers.length}</span>
        <small>Drag to restack · Shift-click for several</small>
      </div>
      <div className="layers-edge">Front</div>
      <ul className="layers-list">
        {actions.layers.map((l) => (
          <li
            key={l.path}
            className={cls(
              sel.has(l.path) && 'on',
              l.hidden && 'is-off',
              l.group && 'in-group',
              drag === l.path && 'is-dragging',
              over?.path === l.path && drag !== l.path && (over.after ? 'drop-after' : 'drop-before'),
            )}
            draggable
            onDragStart={(e) => {
              setDrag(l.path);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', l.label);
            }}
            onDragOver={(e) => {
              if (!drag) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              const r = e.currentTarget.getBoundingClientRect();
              const after = e.clientY > r.top + r.height / 2;
              if (over?.path !== l.path || over.after !== after) setOver({ path: l.path, after });
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop();
            }}
            onDragEnd={() => {
              setDrag(null);
              setOver(null);
            }}
          >
            <span className="layer-grip" aria-hidden>
              <GripVertical size={12} />
            </span>
            <button
              type="button"
              className="layer-name"
              onClick={(e) => actions.selectLayer(l.path, e.shiftKey)}
              title={l.path}
            >
              <span className="layer-ico">{LAYER_ICON[l.kind] ?? <Square size={13} />}</span>
              <span className="layer-label">{l.label}</span>
              {l.deco && <em>template</em>}
              {l.group && <em>group</em>}
            </button>
            <span className="layer-acts">
              <button type="button" onClick={() => actions.layerZ(l.path, 'up')} title="Bring forward" aria-label="Bring forward">
                <ChevronUp size={13} />
              </button>
              <button type="button" onClick={() => actions.layerZ(l.path, 'down')} title="Send backward" aria-label="Send backward">
                <ChevronDown size={13} />
              </button>
              <button
                type="button"
                className={cls(l.hidden && 'on')}
                onClick={() => actions.layerToggle(l.path, 'hidden')}
                title={l.hidden ? 'Switch on' : 'Switch off'}
                aria-label={l.hidden ? 'Switch on' : 'Switch off'}
              >
                {l.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
              <button
                type="button"
                className={cls(l.locked && 'on')}
                onClick={() => actions.layerToggle(l.path, 'lock')}
                disabled={l.admin && !actions.isAdmin}
                title={l.admin ? 'Brand lock (admins only)' : l.locked ? 'Unlock' : 'Lock'}
                aria-label={l.locked ? 'Unlock' : 'Lock'}
              >
                {l.locked ? <Lock size={13} /> : <Unlock size={13} />}
              </button>
            </span>
          </li>
        ))}
      </ul>
      <div className="layers-edge">Back</div>
    </Pop>
  );
}

const INSERTS: { kind: InsertKind; label: string }[] = [
  { kind: 'heading', label: 'Heading' },
  { kind: 'text', label: 'Text' },
  { kind: 'image', label: 'Image' },
  { kind: 'icon', label: 'Icon' },
  { kind: 'lineart', label: 'Line art' },
  { kind: 'qr', label: 'QR code' },
  { kind: 'table', label: 'Table' },
  { kind: 'chart', label: 'Chart' },
  { kind: 'embed', label: 'Video' },
];

/** The px a widget is laid out at (its width, and its box's height at that scale): what Claude designs for. */
function widgetSize(el: Pick<WidgetElement, 'width' | 'box'>): { w: number; h: number } {
  const bw = el.box?.w ?? 60;
  const bh = el.box?.h ?? 68;
  const w = el.width || Math.round((1280 * bw) / 100);
  return { w, h: Math.round((w * bh * 720) / (bw * 1280)) };
}

function InsertMenu({ actions, slideRef }: { actions: EditActions; slideRef?: React.RefObject<HTMLElement | null> }) {
  const [photos, setPhotos] = useState(false);
  /** Insert → Prototype: the dialog for a Figma prototype, a website or an HTML upload. */
  const [page, setPage] = useState(false);
  /** Insert → Interactive: own HTML (a calculator, a stepper…) running on the slide; 'ai' = describe it to Claude. */
  const [widget, setWidget] = useState<false | 'code' | 'ai'>(false);
  // Image: straight to the file picker; the picture lands on the slide once chosen (no empty box first).
  const file = useRef<HTMLInputElement>(null);
  const addImage = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) {
      notify({ title: 'Not a picture', message: 'Pick an image file (PNG, JPEG, WebP, SVG or GIF).' });
      return;
    }
    try {
      const dataUrl = await prepareImage(f);
      // Without storage the picture stays inline (the API moves data URLs to Storage on save).
      const src = await api.uploadImage(dataUrl).then((r) => r.url, () => dataUrl);
      actions.insert('image', undefined, { src, alt: f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ') });
    } catch {
      notify({ title: 'Could not add the picture', message: 'That file could not be read. Try another one.' });
    }
  };
  return (
    <>
    <input
      ref={file}
      type="file"
      accept="image/*"
      hidden
      onChange={(e) => {
        void addImage(e.target.files?.[0]);
        e.target.value = '';
      }}
    />
    {page && <PageDialog onClose={() => setPage(false)} onInsert={(el) => actions.insert('embed', undefined, el)} />}
    {widget && (
      <WidgetDialog
        ai={widget === 'ai'}
        look={lookOf(slideRef?.current ?? null)}
        size={widgetSize({})}
        onClose={() => setWidget(false)}
        onSave={(patch) => actions.insert('widget', undefined, patch)}
      />
    )}
    {photos && (
      <StockPhotoDialog
        onClose={() => setPhotos(false)}
        onPick={(p) => actions.insert('image', undefined, { src: p.src, alt: p.alt })}
      />
    )}
    <Pop
      icon={<PlusSquare size={14} />}
      label="Insert"
      title="Add text, a picture, an icon or a shape anywhere"
      className="insert-pop"
    >
      <div className="insert-grid">
        {INSERTS.map((it) => (
          <button
            key={it.kind}
            type="button"
            className="insert-btn"
            onClick={(e) => {
              (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
              if (it.kind === 'image') file.current?.click();
              else actions.insert(it.kind);
            }}
          >
            <span className={`insert-ico ins-${it.kind}`} aria-hidden />
            {it.label}
          </button>
        ))}
        <button
          type="button"
          className="insert-btn"
          onClick={(e) => {
            (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
            setPhotos(true);
          }}
        >
          <span className="insert-ico ins-photo" aria-hidden />
          Photo
        </button>
        <button
          type="button"
          className="insert-btn"
          onClick={(e) => {
            (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
            setPage(true);
          }}
          title="A Figma prototype, a website or an HTML design, live in a device"
        >
          <span className="insert-ico ins-page" aria-hidden />
          Prototype
        </button>
        <button
          type="button"
          className="insert-btn"
          onClick={(e) => {
            (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
            setWidget('code');
          }}
          title="Your own HTML that runs on the slide: a calculator, a stepper, a live drawing"
        >
          <span className="insert-ico ins-widget" aria-hidden />
          Own HTML
        </button>
      </div>
      <div className="insert-sub">Interactive · runs when presenting</div>
      <div className="insert-widgets">
        {WIDGET_PRESETS.map((w) => (
          <button
            key={w.kind}
            type="button"
            className="tool-btn"
            title={w.hint}
            onClick={(e) => {
              (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
              actions.insert('widget', undefined, presetWidget(w.kind));
            }}
          >
            {PRESET_ICONS[w.kind]} {w.label}
          </button>
        ))}
        <button
          type="button"
          className="tool-btn insert-ai"
          title="Describe any interactive element; Claude builds it in this slide's colors and fonts"
          onClick={(e) => {
            (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
            setWidget('ai');
          }}
        >
          <Sparkles size={14} /> Describe it to Claude…
        </button>
      </div>
      <div className="insert-sub">Shapes · drop a picture on one to clip it</div>
      <ShapeGrid onPick={(k) => actions.insert(k)} />
      {actions.paste && (
        <button
          type="button"
          className="tool-btn wide"
          onClick={(e) => {
            (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');
            actions.paste?.();
          }}
          title="Paste what you copied (Ctrl+V)"
        >
          <ClipboardPaste size={13} /> Paste
        </button>
      )}
    </Pop>
    </>
  );
}

const PRESET_ICONS: Record<WidgetPresetKind, React.ReactNode> = {
  pricing: <Calculator size={14} />,
  stepper: <ListOrdered size={14} />,
  compare: <ToggleRight size={14} />,
  options: <SwatchBook size={14} />,
};

/** The slide's colors and fonts read off the slide node (its theme variables), for a built-in widget's code. */
export function lookOf(node: HTMLElement | null): WidgetLook {
  const cs = node ? getComputedStyle(node) : null;
  const v = (name: string, d: string) => cs?.getPropertyValue(name).trim() || d;
  const bg = v('--bg', '#0a0a0b');
  return {
    bg,
    fg: v('--fg', '#f2f2f3'),
    card: v('--card', '#141417'),
    accent: v('--accent', '#d4d4d8'),
    brand: v('--brand', '#000000'),
    tone: /^#[0-9a-f]{6}$/i.test(bg) && luminance(bg) >= 0.36 ? 'light' : 'dark',
    display: v('--font-display', "'Poppins', system-ui, sans-serif"),
    body: v('--font-ui', "'Inter Tight Variable', system-ui, sans-serif"),
  };
}

/** Interactive: its name, how to try it, its data (built-in kinds, in the panel) or its code. */
function WidgetControls({
  el,
  onChange,
  onMore,
  slideRef,
}: {
  el: WidgetElement;
  onChange: (el: DeckElement) => void;
  onMore?: () => void;
  slideRef?: React.RefObject<HTMLElement | null>;
}) {
  const [open, setOpen] = useState(false);
  // A built-in widget opens in the code dialog as its generated document; saving makes it plain HTML.
  const asCode: WidgetElement = el.preset ? { ...el, html: presetHtml(el.preset, lookOf(slideRef?.current ?? null)) } : el;
  return (
    <div className="editbar-controls">
      <span className="item-label" title="Double-click it to try it here; it runs by itself when presenting">
        {el.name || (el.preset ? presetLabel(el.preset) : 'Interactive')}
      </span>
      {el.preset && onMore && (
        <button type="button" className="tool-btn" onClick={onMore} title="Its steps, prices, options… in the right panel">
          <SlidersHorizontal size={14} /> Edit
        </button>
      )}
      <button
        type="button"
        className="tool-btn"
        onClick={() => setOpen(true)}
        title={el.preset ? 'Its code, to change it freely (it then no longer follows the panel or the slide colors)' : 'Change its HTML, name or layout width'}
      >
        <Code2 size={14} /> {el.preset ? 'Code' : 'Edit code'}
      </button>
      {open && (
        <WidgetDialog
          el={asCode}
          look={lookOf(slideRef?.current ?? null)}
          size={widgetSize(el)}
          onClose={() => setOpen(false)}
          onSave={(patch) => {
            const next: WidgetElement = { ...el, ...patch };
            // Its code was saved: it is plain HTML from now on.
            if (el.preset && patch.html !== undefined) delete next.preset;
            onChange(next);
          }}
        />
      )}
    </div>
  );
}

/** Several elements selected: align, distribute, switch off together. */
function GroupControls({ actions, count }: { actions: EditActions; count: number }) {
  const A = ({ k, title, icon }: { k: Parameters<EditActions['align']>[0]; title: string; icon: React.ReactNode }) => (
    <button type="button" className="tog" onClick={() => actions.align(k)} title={title} aria-label={title}>
      {icon}
    </button>
  );
  return (
    <div className="editbar-controls group-controls">
      <span className="item-label">{actions.grouped ? `Group of ${count}` : `${count} selected`}</span>
      <button
        type="button"
        className={cls('tool-btn', actions.grouped && 'on')}
        onClick={actions.grouped ? actions.ungroup : actions.makeGroup}
        title={actions.grouped ? 'Ungroup (Ctrl+Shift+G)' : 'Group: select, move and style them as one (Ctrl+G)'}
      >
        {actions.grouped ? <Ungroup size={14} /> : <Group size={14} />} {actions.grouped ? 'Ungroup' : 'Group'}
      </button>
      <A k="left" title="Align left edges" icon={<AlignStartVertical size={14} />} />
      <A k="hcenter" title="Align centers (horizontal)" icon={<AlignCenterVertical size={14} />} />
      <A k="right" title="Align right edges" icon={<AlignEndVertical size={14} />} />
      <A k="top" title="Align tops" icon={<AlignStartHorizontal size={14} />} />
      <A k="vcenter" title="Align middles" icon={<AlignCenterHorizontal size={14} />} />
      <A k="bottom" title="Align bottoms" icon={<AlignEndHorizontal size={14} />} />
      <button
        type="button"
        className="tog"
        onClick={() => actions.distribute('h')}
        disabled={count < 3}
        title="Space evenly, side to side"
      >
        <AlignHorizontalSpaceAround size={14} />
      </button>
      <button
        type="button"
        className="tog"
        onClick={() => actions.distribute('v')}
        disabled={count < 3}
        title="Space evenly, top to bottom"
      >
        <AlignVerticalSpaceAround size={14} />
      </button>
    </div>
  );
}

/** Font, size, weight, color, case, alignment and gradient for one text element. */
/**
 * The text tools on the floating bar: font, size, color, bold, italic, alignment. The rest (weight, case,
 * gradient, spacing, effects) is in the right panel's "Selected" section.
 */
function TextQuick({ el, onChange }: { el: TextElement; onChange: (el: DeckElement) => void }) {
  const st = el.style ?? {};
  const set = (patch: Partial<TextStyle>) => {
    const next: TextStyle = { ...st, ...patch };
    (Object.keys(next) as (keyof TextStyle)[]).forEach((k) => next[k] === undefined && delete next[k]);
    onChange({ ...el, style: Object.keys(next).length ? next : undefined });
  };
  const scale = st.scale ?? 1;
  const step = (d: number) => set({ scale: Math.round(Math.min(3, Math.max(0.4, scale + d)) * 100) / 100 });
  const bold = (st.weight ?? 0) >= 600;
  const AlignIcon = st.align === 'center' ? AlignCenter : st.align === 'right' ? AlignRight : AlignLeft;
  return (
    <div className="editbar-controls text-quick">
      <FontSelect
        value={st.font}
        onChange={(font) => set({ font })}
        empty="Font"
        className="field font-select quick-font"
        extra={[
          { value: 'display', label: 'Deck heading font' },
          { value: 'body', label: 'Deck text font' },
        ]}
      />
      <div className="stepper" title="Font size">
        <button type="button" onClick={() => step(-0.1)} aria-label="Smaller">
          <Minus size={13} />
        </button>
        <span>{Math.round(scale * 100)}%</span>
        <button type="button" onClick={() => step(0.1)} aria-label="Bigger">
          <Plus size={13} />
        </button>
      </div>
      <label className={cls('swatch', st.color && 'on')} title="Text color">
        <input type="color" value={st.color ?? '#ffffff'} onChange={(e) => set({ color: e.target.value })} />
        <span style={{ background: st.color ?? 'conic-gradient(#f43f5e,#f59e0b,#22c55e,#3b82f6,#a855f7,#f43f5e)' }} />
      </label>
      <button
        type="button"
        className={cls('tog', bold && 'on')}
        onClick={() => set({ weight: bold ? undefined : 700 })}
        title="Bold (weight: right panel)"
        aria-pressed={bold}
      >
        <Bold size={14} />
      </button>
      <button
        type="button"
        className={cls('tog', st.italic && 'on')}
        onClick={() => set({ italic: st.italic ? undefined : true })}
        title="Italic"
        aria-pressed={!!st.italic}
      >
        <Italic size={14} />
      </button>
      <Pop icon={<AlignIcon size={14} />} title="Alignment" on={!!st.align} className="align-pop">
        <div className="seg-mini" role="group" aria-label="Alignment">
          {(['left', 'center', 'right'] as const).map((a) => {
            const Icon = a === 'left' ? AlignLeft : a === 'center' ? AlignCenter : AlignRight;
            return (
              <button
                key={a}
                type="button"
                className={cls(st.align === a && 'on')}
                onClick={() => set({ align: st.align === a ? undefined : a })}
                title={`Align ${a}`}
                aria-label={`Align ${a}`}
              >
                <Icon size={14} />
              </button>
            );
          })}
        </div>
      </Pop>
    </div>
  );
}

function TextControls({
  el,
  onChange,
  palette = [],
}: {
  el: TextElement;
  onChange: (el: DeckElement) => void;
  /** Brand kit colors (deck.theme.brandKit). */
  palette?: string[];
}) {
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
      <FontSelect
        value={st.font}
        onChange={(font) => set({ font })}
        empty="Font: auto"
        extra={[
          { value: 'display', label: 'Deck heading font' },
          { value: 'body', label: 'Deck text font' },
        ]}
      />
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
      {palette.length > 0 && (
        <span className="kit-dots" role="group" aria-label="Brand kit colors">
          {palette.slice(0, 6).map((c) => (
            <button
              key={c}
              type="button"
              className={cls(st.color?.toLowerCase() === c.toLowerCase() && 'on')}
              style={{ background: c }}
              onClick={() => set({ color: c })}
              title={`Brand kit color ${c}`}
              aria-label={`Brand kit color ${c}`}
            />
          ))}
        </span>
      )}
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
  const ref = useRef<HTMLDetailsElement>(null);
  // Close the panel on a click elsewhere.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);
  const inline = useContext(PopInline);
  const body = (
    <>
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
        {el.box && (
          <button
            type="button"
            className="tool-btn"
            onClick={() => onChange(withBox(el, el.box?.opacity !== undefined ? { opacity: el.box.opacity } : undefined))}
            title="Put it back where the template has it"
          >
            <RotateCcw size={14} /> Reset position
          </button>
        )}
    </>
  );
  if (inline) {
    return (
      <InlineGroup icon={<Move size={14} />} name="Position" className="pos-group">
        {body}
      </InlineGroup>
    );
  }
  return (
    <details className="box-pop" ref={ref}>
      <summary className={cls('tool-btn', !!el.box && Object.keys(el.box).some((k) => k !== 'opacity') && 'on')} title="Layer and rotation">
        <Move size={14} /> Position
      </summary>
      <div className="box-controls">{body}</div>
    </details>
  );
}

/**
 * Opacity of the selection (elements, a card, several Shift-clicked ones): the current % on the button, a slider,
 * quick values and a number field. Keys 1–9 / 0 do the same (10–90% / 100%).
 */
function OpacityControl({ value, count, actions }: { value: number; count: number; actions: EditActions }) {
  const pct = Math.round(value * 100);
  const dragging = useRef(false);
  return (
    <Pop
      icon={<Droplet size={14} />}
      label={`${pct}%`}
      name="Opacity"
      title={count > 1 ? `Opacity of the ${count} selected (keys 1–9, 0 = 100%)` : 'Opacity (keys 1–9, 0 = 100%)'}
      on={pct < 100}
      className="opacity-pop"
    >
      <label className="pop-range">
        <span>Opacity</span>
        <input
          type="range"
          className="ui-range"
          min={5}
          max={100}
          step={1}
          value={pct}
          style={{ '--f': (pct - 5) / 95 } as CSSProperties}
          onPointerDown={() => {
            // One undo step for the whole drag.
            actions.opacity(value);
            dragging.current = true;
          }}
          onPointerUp={() => (dragging.current = false)}
          onChange={(e) => actions.opacity(Number(e.target.value) / 100, dragging.current)}
          aria-label="Opacity"
        />
        <input
          type="number"
          className="opacity-num"
          min={5}
          max={100}
          value={pct}
          onChange={(e) => e.target.value && actions.opacity(Number(e.target.value) / 100)}
          aria-label="Opacity in percent"
        />
      </label>
      <div className="seg-mini opacity-quick">
        {[10, 25, 50, 75, 100].map((v) => (
          <button key={v} type="button" className={cls(pct === v && 'on')} onClick={() => actions.opacity(v / 100)}>
            {v}%
          </button>
        ))}
      </div>
    </Pop>
  );
}

const KIND_LABEL: Record<DeckElement['kind'], string> = {
  text: 'Text',
  image: 'Image',
  button: 'Button',
  icon: 'Icon',
  lineart: 'Line art',
  shape: 'Shape',
  table: 'Table',
  chart: 'Chart',
  embed: 'Video',
  widget: 'Interactive',
};


export interface EditBarProps {
  /** Show the line-art options (right panel). */
  onShowArt?: () => void;
  path: string | null;
  element: DeckElement | null;
  error: string | null;
  onChange: (el: DeckElement) => void;
  /** The selected text is being typed in: show selection formatting instead of whole-text styles. */
  typing: boolean;
  brand: string;
  /** Brand kit colors applied to the deck: swatches in the color pickers. */
  palette?: string[];
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  /** The selected image is in crop mode. */
  cropping?: boolean;
  onCrop?: (on: boolean) => void;
  /** Items, free elements, groups, locks, styles (see SlideView). */
  actions: EditActions;
  /** The selected element is locked for this person. */
  locked: boolean;
  /** The slide's background scene is selected. */
  background?: BackgroundActions | null;
  brandColor?: string;
  /** A whole card is selected: its box (as a frame element) and how to change it. */
  item?: { el: DeckElement; onChange: (el: DeckElement) => void } | null;
  /** Rulers and guides around the slide (Shift+R). */
  rulers?: boolean;
  onRulers?: () => void;
  /** The slide: the floating bar sits over the selection on it. */
  slideRef: RefObject<HTMLElement | null>;
  /** The right panel's slot for the "Selected" section (null while the panel is closed). */
  panelSlot?: HTMLElement | null;
  /** Show the selection's settings in the right panel (opens it). */
  onMore?: () => void;
  /** The slide's type (title, section, body, closing) and name, shown at the start of the bar. */
  slideKind?: { type: string; label: string; block?: string };
}

export function EditBar({
  path,
  element,
  error,
  onChange,
  typing,
  brand,
  palette = [],
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  cropping,
  onCrop,
  actions,
  locked,
  background,
  brandColor = '#000000',
  item,
  rulers,
  onRulers,
  onShowArt,
  slideRef,
  panelSlot,
  onMore,
  slideKind,
}: EditBarProps) {
  const fileRef = useRef<HTMLInputElement>(null);

  const [uploading, setUploading] = useState(false);
  const [photosOpen, setPhotosOpen] = useState(false);
  const [logosOpen, setLogosOpen] = useState(false);
  /** Background removal running (its phase), or null. */
  const [cutting, setCutting] = useState<CutPhase | null>(null);
  const [cutError, setCutError] = useState<string | null>(null);
  const cutBg = async () => {
    if (element?.kind !== 'image' || !element.src || !path) return;
    // The picture it started on, even if another element gets selected meanwhile.
    const before = element;
    const at = path;
    setCutting('process');
    setCutError(null);
    actions?.work({ path: at, phase: 'process', share: 0 });
    try {
      const dataUrl = await removeBackgroundOf(before.src, (p) => {
        setCutting(p.phase);
        actions?.work({ path: at, ...p });
      });
      // Show what was taken out (wipe over a checkerboard) while the result uploads.
      actions?.work({ path: at, phase: 'reveal', share: 1, result: dataUrl });
      const [src] = await Promise.all([
        api.uploadImage(dataUrl).then(
          (r) => r.url,
          () => dataUrl, // no storage: keep it inline, the API moves it on save
        ),
        new Promise((r) => setTimeout(r, REVEAL_MS + 150)),
      ]);
      actions?.setElementAt(at, { ...before, src });
    } catch (e) {
      const m = (e as Error).message || '';
      setCutError(m || 'Could not remove the background');
      void notify({
        title: 'Couldn’t remove the background',
        message: /fetch|network|load the picture/i.test(m)
          ? 'The picture or the model couldn’t be downloaded. Check your connection and try again.'
          : m || 'Something went wrong while removing the background. Try again.',
      });
    } finally {
      actions?.work(null);
      setCutting(null);
    }
  };
  // One line: when the tools don't fit, labels go (icons + tooltips); only if even that is too wide does it wrap.
  const barRef = useRef<HTMLDivElement>(null);
  const fit = useCallback(() => {
    const bar = barRef.current;
    if (!bar) return;
    // It may be wider than the slide (a short window = a narrow slide): up to the canvas column, centred on the slide.
    const col = bar.closest<HTMLElement>('.stage-col');
    if (col && bar.closest('.editor')) bar.style.maxWidth = `${Math.max(bar.parentElement?.clientWidth ?? 0, col.clientWidth - 32)}px`;
    bar.classList.remove('is-tidy', 'is-compact', 'is-folded', 'is-wrap');
    bar.querySelectorAll('[data-over]').forEach((n) => n.removeAttribute('data-over'));
    const over = () => bar.scrollWidth > bar.clientWidth + 1;
    // Step by step: secondary labels first, then all labels…
    for (const step of ['is-tidy', 'is-compact']) {
      if (!over()) return;
      bar.classList.add(step);
    }
    if (!over()) return;
    // …then the last tools fold behind “More tools” (they stay in place, so their pop-ups keep working).
    bar.classList.add('is-folded');
    const tools: Element[] = [];
    for (const child of Array.from(bar.children)) {
      if (child.matches('.editbar-target, .editbar-actions, .editbar-fold')) continue;
      if (child.matches('.editbar-controls')) tools.push(...Array.from(child.children));
      else tools.push(child);
    }
    for (let i = tools.length - 1; i >= 0 && over(); i--) tools[i].setAttribute('data-over', '');
    if (over()) bar.classList.add('is-wrap');
  }, []);
  /** The folded tools shown on a second row. */
  const [unfold, setUnfold] = useState(false);
  useEffect(() => setUnfold(false), [path]);
  useLayoutEffect(fit);
  useEffect(() => {
    const slot = barRef.current?.parentElement;
    if (!slot) return;
    const ro = new ResizeObserver(fit);
    ro.observe(slot);
    const col = slot.closest('.stage-col');
    if (col) ro.observe(col);
    return () => ro.disconnect();
  }, [fit]);
  // The shared mockup library, for the frame picker (loaded once a picture is selected).
  const library = useMockupLibrary(element?.kind === 'image' || (element?.kind === 'embed' && isPageElement(element)));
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

  const free = actions.free;
  const multi = actions.multi.length > 0;
  const shapeText = element?.kind === 'shape' && element.text?.value ? element.text : null;
  const what = element
    ? element.kind === 'embed' && isPageElement(element)
      ? 'Prototype'
      : `${KIND_LABEL[element.kind]}${element.kind === 'text' ? ` · ${element.role}` : ''}`
    : item
      ? 'Card'
      : background
        ? 'Background'
        : null;

  // ---------- floating bar: the few tools used most, on the selection ----------
  const more = onMore && (
    <button type="button" className="tog float-more" onClick={onMore} title="All settings for this (right panel)" aria-label="More settings">
      <PanelRight size={14} />
    </button>
  );
  const imageQuick = element?.kind === 'image' && !element.qr && !cropping && (
    <div className="editbar-controls">
      <Pop
        icon={uploading ? <Loader2 size={14} className="spin" /> : <ImageUp size={14} />}
        label={uploading ? 'Uploading…' : element.src ? 'Replace' : 'Add picture'}
        title="Upload a picture, pick a free photo or paste a link"
        className="replace-pop"
      >
        <button type="button" className="tool-btn" onClick={() => fileRef.current?.click()} disabled={uploading}>
          <ImageUp size={14} /> Upload from computer
        </button>
        <button type="button" className="tool-btn" onClick={() => setPhotosOpen(true)}>
          <Camera size={14} /> Free photos (Unsplash)
        </button>
        <button type="button" className="tool-btn" onClick={() => setLogosOpen(true)}>
          <Shapes size={14} /> Client logo (logo library)
        </button>
        <input
          className="field"
          placeholder="…or paste an image link"
          defaultValue={element.src.startsWith('data:') ? '' : element.src}
          key={element.src.slice(0, 64)}
          onBlur={(e) =>
            e.target.value !== element.src && e.target.value && onChange({ ...element, src: e.target.value, crop: undefined })
          }
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          aria-label="Image link"
        />
        {element.src && (
          <button type="button" className="tool-btn" onClick={() => onChange({ ...element, src: '', crop: undefined })}>
            <Trash2 size={14} /> Remove the picture (keep the frame)
          </button>
        )}
      </Pop>
      {element.src && onCrop && (
        <button type="button" className="tool-btn" onClick={() => onCrop(true)} title="Crop: move and zoom the picture inside its frame">
          <Crop size={14} /> Crop
        </button>
      )}
      {element.src && (
        <button
          type="button"
          className="tool-btn keep-label"
          onClick={cutBg}
          disabled={cutting !== null}
          title={cutError ?? 'Remove the background (runs in your browser; the first time downloads the model)'}
        >
          {cutting !== null ? <Loader2 size={14} className="spin" /> : <Eraser size={14} />}{' '}
          {cutting === 'download' ? 'Getting model…' : cutting ? 'Removing…' : cutError ? 'Retry' : 'Remove bg'}
        </button>
      )}
      <MockupPicker
        el={element}
        library={library}
        onPick={(frame, mockup) => {
          const next: ImageElement = { ...element, frame, mockup };
          if (!mockup) delete next.mockup;
          onChange(next);
        }}
      />
    </div>
  );
  const floatTools = (() => {
    if (!element && item && !typing) {
      return (
        <>
          {actions.items.length > 0 && <ItemControls key={actions.items[0]?.path} actions={actions} />}
          <button type="button" className="tog" onClick={actions.copy} title="Copy the card (Ctrl+C), paste on a slide with the same kind of cards">
            <Copy size={14} />
          </button>
          {more}
        </>
      );
    }
    if (!element) return null;
    if (locked) {
      return (
        <>
          <span className="lock-note">
            <Lock size={13} /> {element.lock === 'admin' ? 'Brand lock: only admins can change this' : 'Locked'}
          </span>
          {element.lock === 'pm' && (
            <button type="button" className="tool-btn" onClick={() => actions.setLock(undefined)}>
              <Unlock size={14} /> Unlock
            </button>
          )}
          {more}
        </>
      );
    }
    return (
      <>
        {multi && !typing && <GroupControls actions={actions} count={actions.multi.length + 1} />}
        {element.kind === 'text' && (typing ? <RichControls brand={brand} /> : <TextQuick el={element} onChange={onChange} />)}
        {element.kind === 'image' && cropping && <CropControls el={element} onChange={onChange} onDone={() => onCrop?.(false)} />}
        {element.kind === 'image' && element.qr && !cropping && <QrControls el={element} onChange={onChange} />}
        {imageQuick}
        {element.kind === 'table' && !typing && <TableControls el={element} onChange={onChange} />}
        {element.kind === 'chart' && <ChartControls el={element} onChange={onChange} />}
        {element.kind === 'widget' && <WidgetControls el={element} onChange={onChange} onMore={onMore} slideRef={slideRef} />}
        {element.kind === 'embed' &&
          (isPageElement(element) ? (
            <PageControls el={element} onChange={onChange} library={library} />
          ) : (
            <EmbedControls el={element} onChange={onChange} />
          ))}
        {element.kind === 'shape' &&
          (typing ? <RichControls brand={brand} /> : <ShapeControls el={element} onChange={onChange} onUnclip={actions.unclip} />)}
        {shapeText && !typing && (
          <TextQuick
            el={shapeText}
            onChange={(t) => t.kind === 'text' && element.kind === 'shape' && onChange({ ...element, text: t })}
          />
        )}
        {element.kind === 'icon' && (
          <div className="editbar-controls">
            <button
              type="button"
              className="tool-btn"
              onClick={() => fileRef.current?.click()}
              title="Upload a logo or icon (SVG or PNG)"
              disabled={uploading}
            >
              {uploading ? <Loader2 size={15} className="spin" /> : <ImageUp size={15} />} {uploading ? 'Uploading…' : 'Upload logo'}
            </button>
            {element.src ? (
              <button type="button" className="tool-btn" onClick={() => onChange({ ...element, src: undefined })} title="Use a built-in icon instead">
                <Trash2 size={14} /> Use icon
              </button>
            ) : (
              <select
                className="field"
                value={element.name}
                onChange={(e) => onChange({ ...element, name: e.target.value as IconName })}
                aria-label="Icon"
              >
                {ICON_NAMES.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            )}
          </div>
        )}
        {element.kind === 'lineart' && (
          <button type="button" className="tool-btn" onClick={() => onShowArt?.()} title="Pick or make a drawing (right panel)">
            <PenLine size={14} /> {element.art ? element.art.name : (LINEART_LABELS[element.name] ?? element.name)}
          </button>
        )}
        {!typing && !cropping && (
          <span className="float-acts">
            {free ? (
              <>
                <button type="button" className="tog" onClick={actions.duplicateFree} title="Duplicate (Ctrl+D)">
                  <CopyPlus size={14} />
                </button>
                <button type="button" className="tog" onClick={actions.removeFree} title="Delete (Del)">
                  <Trash2 size={14} />
                </button>
              </>
            ) : (
              <button
                type="button"
                className={cls('tog', element.hidden && 'on')}
                onClick={() => actions.setHidden(!element.hidden)}
                title={element.hidden ? 'Show it again' : 'Delete (Del): bring it back from Layers or with Ctrl+Z'}
              >
                {element.hidden ? <Eye size={14} /> : <Trash2 size={14} />}
              </button>
            )}
          </span>
        )}
        {!cropping && more}
      </>
    );
  })();

  // ---------- right panel: everything else for the selection ----------
  const paneTools = (() => {
    if (!element && background) return <BackgroundControls bg={background} brand={brandColor} />;
    if (!element && item) {
      return (
        <>
          <p className="sel-hint">Drag the card · handles resize · click inside to edit its text</p>
          <BoxControls el={item.el} onChange={item.onChange} />
          <OpacityControl value={item.el.box?.opacity ?? 1} count={1} actions={actions} />
        </>
      );
    }
    if (!element) return null;
    if (locked) return <MoreControls el={element} onChange={onChange} actions={actions} />;
    const textEl = element.kind === 'text' ? element : shapeText;
    const setText = (t: DeckElement) =>
      element.kind === 'text' ? onChange(t) : t.kind === 'text' && element.kind === 'shape' && onChange({ ...element, text: t });
    return (
      <>
        {textEl && (
          <InlineGroup icon={<Type size={14} />} name="Text">
            <TextControls el={textEl} onChange={setText} palette={palette} />
          </InlineGroup>
        )}
        {element.kind === 'text' && <SpacingControls el={element} onChange={onChange} />}
        {element.kind === 'text' && <TextEffects el={element} path={path} onChange={onChange} />}
        {element.kind === 'image' && !element.qr && (
          <>
            <InlineGroup icon={<FlipHorizontal2 size={14} />} name="Flip">
              <span className="flip-btns" role="group" aria-label="Flip">
                <button
                  type="button"
                  className={cls('tog', element.flipX && 'on')}
                  onClick={() => onChange(flipped(element, 'x'))}
                  title="Flip horizontal (Shift+H)"
                  aria-pressed={!!element.flipX}
                >
                  <FlipHorizontal2 size={15} /> Horizontal
                </button>
                <button
                  type="button"
                  className={cls('tog', element.flipY && 'on')}
                  onClick={() => onChange(flipped(element, 'y'))}
                  title="Flip vertical (Shift+V)"
                  aria-pressed={!!element.flipY}
                >
                  <FlipVertical2 size={15} /> Vertical
                </button>
              </span>
            </InlineGroup>
            {sceneOf(element.frame, element.mockup) && <MockupLookControls el={element} onChange={onChange} />}
            <ScreenPictures el={element} onChange={onChange} />
            {element.src && <ImageAdjust el={element} onChange={onChange} />}
          </>
        )}
        {element.kind === 'widget' && element.preset && (
          <InlineGroup icon={<SlidersHorizontal size={14} />} name={presetLabel(element.preset)}>
            <PresetEditor preset={element.preset} onChange={(preset) => onChange({ ...element, preset })} />
          </InlineGroup>
        )}
        {element.kind === 'embed' && isPageElement(element) && (
          <InlineGroup icon={<Play size={14} />} name="When presenting">
            <PageSettings el={element} onChange={onChange} />
          </InlineGroup>
        )}
        {element.kind === 'button' && (
          <InlineGroup icon={<Link2 size={14} />} name="Button">
            <input
              className="field"
              key={`l-${element.label}`}
              defaultValue={element.label}
              aria-label="Button label"
              placeholder="Label"
              onBlur={(e) => e.target.value !== element.label && onChange({ ...element, label: e.target.value })}
            />
            <input
              className="field"
              key={`h-${element.href}`}
              defaultValue={element.href}
              aria-label="Button link"
              placeholder="https://…"
              onBlur={(e) => e.target.value !== element.href && onChange({ ...element, href: e.target.value })}
            />
          </InlineGroup>
        )}
        {actions.items.length > 0 && !free && (
          <InlineGroup icon={<Layers size={14} />} name="Card it sits in">
            <ItemControls key={actions.items[0]?.path} actions={actions} />
          </InlineGroup>
        )}
        <BoxControls el={element} onChange={onChange} />
        <OpacityControl value={element.box?.opacity ?? 1} count={actions.multi.length + 1} actions={actions} />
        <AnimateControls el={element} onChange={onChange} nextStep={actions.nextStep} />
        <MoreControls el={element} onChange={onChange} actions={actions} />
      </>
    );
  })();

  return (
    <div className={cls('editbar editbar-top', unfold && 'is-unfolded')} ref={barRef} onMouseDown={(e) => e.stopPropagation()}>
      <div className="editbar-target">
        {slideKind && (
          <span className={`chip slide-type-chip is-${slideKind.type}`} title="This slide’s type: templates style each type. Change it in the slide panel → Type.">
            {slideKind.label}
            {slideKind.block && <em>{slideKind.block}</em>}
          </span>
        )}
        {what && <span className="chip" title={path ?? undefined}>{what}</span>}
      </div>

      {!typing && !cropping && <InsertMenu actions={actions} slideRef={slideRef} />}
      {!typing && !cropping && <LayersPop actions={actions} selected={path} />}

      {/* Shared by the floating bar and the panel: the file input and the photo picker. */}
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
      {photosOpen && element?.kind === 'image' && (
        <StockPhotoDialog
          onClose={() => setPhotosOpen(false)}
          onPick={(p) => onChange({ ...element, src: p.src, alt: p.alt, crop: undefined })}
        />
      )}
      {logosOpen && element?.kind === 'image' && (
        <LogoPicker
          onClose={() => setLogosOpen(false)}
          onPick={([l]) => {
            setLogosOpen(false);
            if (l) onChange(logoImage(l, element));
          }}
        />
      )}

      {floatTools && (
        <FloatBar slideRef={slideRef} path={path}>
          {floatTools}
        </FloatBar>
      )}
      {panelSlot &&
        paneTools &&
        createPortal(
          <section className="psec is-static sel-pane" data-setting="selection" aria-label="Selected">
            <header className="psec-head">
              <span className="psec-title">
                <b>Selected</b>
                <small>{multi ? `${actions.multi.length + 1} items` : what}</small>
              </span>
            </header>
            <div className="psec-body">
              <PopInline.Provider value>{paneTools}</PopInline.Provider>
            </div>
          </section>,
          panelSlot,
        )}

      <button
        type="button"
        className={cls('tog editbar-fold', unfold && 'on')}
        onClick={() => setUnfold((u) => !u)}
        aria-expanded={unfold}
        title={unfold ? 'Fewer tools' : 'More tools'}
        aria-label={unfold ? 'Fewer tools' : 'More tools'}
      >
        {unfold ? <ChevronsUp size={15} /> : <ChevronsDown size={15} />}
      </button>
      <div className="editbar-actions">
        {error && (
          <span className="editbar-error" title={error}>
            {error}
          </span>
        )}
        {onRulers && (
          <button
            type="button"
            className={cls('tog', rulers && 'on')}
            onClick={onRulers}
            aria-pressed={!!rulers}
            title={rulers ? 'Hide rulers (Shift+R)' : 'Show rulers and guides (Shift+R)'}
            aria-label="Rulers"
          >
            <Ruler size={14} />
          </button>
        )}
        <button type="button" className="tog" onClick={onUndo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
          <Undo2 size={14} />
        </button>
        <button type="button" className="tog" onClick={onRedo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
          <Redo2 size={14} />
        </button>
      </div>
    </div>
  );
}
