'use client';

import { useRef, useState } from 'react';
import { Camera, Eye, FileCode2, Figma, Globe, ImageUp, Link2, Loader2, RefreshCw, Trash2, Upload } from 'lucide-react';
import {
  embedInfo,
  embedOf,
  pageViewport,
  sceneOf,
  sceneScreens,
  type DeckElement,
  type EmbedElement,
  type EmbedInfo,
  type MockupFrame,
} from '@pm-deck/shared';
import { api } from '@/lib/api';
import { apiBase } from '@/lib/apiBase';
import { notify } from '@/lib/dialog';
import { pickImage, imageSrc } from '@/lib/images';
import type { MockupItem } from '@pm-deck/shared';
import { MockupPicker, Pop } from './EditBar';
import { PageOverlay } from './PageEmbed';

/** Width (px) a Figma prototype is pictured at when its device doesn't say (Figma scales it to fit). */
const FIGMA_W = { phone: 390, other: 1280 };

/** The screen's shape (width / height) the page shows on: the device's screen, or the element's own box. */
function screenRatio(el: EmbedElement): number {
  const frame = el.frame ?? 'none';
  const scene = sceneOf(frame, el.mockup);
  if (scene) return sceneScreens(scene)[0].screen;
  if (frame === 'phone') return 9 / 19;
  if (frame === 'browser' || frame === 'laptop') return 16 / 10;
  const w = el.box?.w ?? 50;
  const h = el.box?.h ?? 50;
  return (w * 1280) / (h * 720);
}

/** A device's overall shape (width / height, frame included), roughly; null = a plain box (its own height). */
function deviceRatio(frame: MockupFrame, mockup: EmbedElement['mockup']): number | null {
  const scene = sceneOf(frame, mockup);
  if (scene) return scene.w / scene.h;
  if (frame === 'phone') return 0.47;
  if (frame === 'laptop') return 1.72;
  if (frame === 'browser') return 1.48;
  return null;
}

/** The size (px) to picture a page at for this element: the page's own width, the screen's shape. */
export function stillSize(el: EmbedElement, info: EmbedInfo): { width: number; height: number } {
  const phone = el.frame === 'phone' || sceneOf(el.frame ?? 'none', el.mockup)?.device === 'phone';
  const width = pageViewport(el, info.provider) ?? (phone ? FIGMA_W.phone : FIGMA_W.other);
  const height = Math.round(Math.min(1600, Math.max(200, width / screenRatio(el))));
  return { width, height };
}

/** A fresh preview picture of the element's page (its URL), or throws with a readable message. */
export async function takePageStill(el: EmbedElement): Promise<string> {
  const info = embedOf(el, apiBase());
  if (!info?.src) throw new Error('Add a link or upload a design first');
  const size = stillSize(el, info);
  const { url } = await api.pageStill({
    ...(el.site ? { site: el.site } : { url: info.src }),
    ...size,
    settle: info.provider === 'figma' ? 6000 : 1200,
  });
  return url;
}

/** Upload a design file (.zip or .html): the element's new source. */
export async function uploadDesign(file: File): Promise<NonNullable<EmbedElement['site']>> {
  if (!/\.(zip|html?)$/i.test(file.name)) throw new Error('Pick a .zip of the design (with an index.html) or a single .html file');
  if (file.size > 28 * 1024 * 1024) throw new Error('The file is larger than 28 MB');
  const s = await api.uploadSite(file);
  return { id: s.id, entry: s.entry, name: s.name };
}

export const PAGE_ICON = { figma: Figma, web: Globe, site: FileCode2 } as const;

/**
 * Floating-bar tools for a page, Figma prototype or uploaded design: where it comes from (link or upload),
 * the device it shows in, its preview picture and a full-screen preview.
 */
export function PageControls({
  el,
  onChange,
  library,
}: {
  el: EmbedElement;
  onChange: (el: DeckElement) => void;
  library: MockupItem[] | null;
}) {
  const info = embedOf(el, apiBase());
  const provider = info?.provider === 'figma' || info?.provider === 'site' ? info.provider : 'web';
  const Icon = PAGE_ICON[provider];
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'upload' | 'still' | 'picture' | null>(null);
  const [preview, setPreview] = useState(false);

  /** Change the element, then picture its page again when what the picture shows changed. */
  const changeAndShoot = async (next: EmbedElement) => {
    onChange(next);
    setBusy('still');
    try {
      onChange({ ...next, poster: await takePageStill(next) });
    } catch (err) {
      notify({
        tone: 'info',
        title: 'No preview picture this time',
        message: `${(err as Error).message.replace(/\.$/, '')}. It still works when presenting; you can upload your own picture from the Picture menu.`,
      });
    } finally {
      setBusy(null);
    }
  };

  const setLink = (raw: string) => {
    const url = raw.trim();
    if (url === el.url && !el.site) return;
    if (url && !embedInfo(url)) return notify({ title: 'That is not a web address', message: 'Paste a link starting with https://' });
    const next: EmbedElement = { ...el, url };
    delete next.site;
    if (url) void changeAndShoot(next);
    else onChange(next);
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy('upload');
    try {
      const site = await uploadDesign(file);
      setBusy(null);
      await changeAndShoot({ ...el, site, url: '' });
    } catch (err) {
      notify({ title: 'Couldn’t upload the design', message: (err as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const setDevice = (frame: MockupFrame, mockup: EmbedElement['mockup']) => {
    const next: EmbedElement = { ...el, frame, mockup };
    if (!mockup) delete next.mockup;
    // In a device the height follows the device; a plain box gets a height back.
    if (frame !== 'none' && next.box?.h !== undefined) {
      const { h: _h, ...box } = next.box;
      next.box = box;
    } else if (frame === 'none' && next.box && next.box.h === undefined) {
      next.box = { ...next.box, h: Math.min(80, ((next.box.w ?? 50) * 1280) / 720 / 1.6) };
    }
    // A taller device (laptop → phone) keeps the slide's height: narrower, same centre, still on the slide.
    const ratio = deviceRatio(frame, mockup);
    if (ratio && next.box) {
      const w = next.box.w ?? 50;
      const fit = Math.min(w, (88 * 720 * ratio) / 1280);
      const cx = (next.box.x ?? 0) + w / 2;
      const h = (fit * 1280) / ratio / 720;
      next.box = {
        ...next.box,
        w: Math.round(fit * 10) / 10,
        x: Math.round(Math.min(Math.max(0, cx - fit / 2), 100 - fit) * 10) / 10,
        y: Math.round(Math.min(Math.max(0, next.box.y ?? 0), Math.max(0, 100 - h)) * 10) / 10,
      };
    }
    // The page is laid out at another width (phone ↔ desktop), or its screen changed shape: picture it again.
    const before = info ? stillSize(el, info) : null;
    const after = info ? stillSize(next, info) : null;
    if (info?.src && before && after && (before.width !== after.width || Math.abs(before.height - after.height) > 40)) void changeAndShoot(next);
    else onChange(next);
  };

  const sourceLabel = el.site ? el.site.name : info?.src ? info.label : 'Add a page';
  return (
    <div className="editbar-controls page-controls">
      <Pop
        icon={busy === 'upload' ? <Loader2 size={14} className="spin" /> : <Icon size={14} />}
        label={busy === 'upload' ? 'Uploading…' : sourceLabel}
        name="Page or prototype"
        title="Where it comes from: a Figma or web link, or an uploaded HTML design"
        className="page-source-pop"
      >
        <label className="page-link">
          <Link2 size={14} />
          <input
            className="field"
            placeholder="Paste a Figma prototype or website link"
            defaultValue={el.site ? '' : el.url}
            key={el.site ? el.site.id : el.url}
            onBlur={(e) => setLink(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            aria-label="Figma or website link"
          />
        </label>
        <button type="button" className="tool-btn" onClick={() => fileRef.current?.click()} disabled={busy !== null}>
          <Upload size={14} /> {el.site ? 'Replace the HTML design' : 'Upload an HTML design (.zip or .html)'}
        </button>
        <small className="fine-note">
          A zip of the built site with an index.html (Figma Sites, Framer and Webflow exports, a static build). Up to
          28 MB. It runs sandboxed: it can’t reach the deck or anyone’s sign-in.
        </small>
        {provider === 'figma' && <small className="fine-note">Share the Figma file as “Anyone with the link can view”, or the client sees a sign-in page.</small>}
        {provider === 'web' && info?.src && <small className="fine-note">Some sites refuse to show inside another page; Full screen and New tab still work.</small>}
      </Pop>
      <input
        ref={fileRef}
        type="file"
        accept=".zip,.html,.htm,application/zip,text/html"
        hidden
        onChange={(e) => {
          void upload(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <MockupPicker
        el={{ frame: el.frame ?? 'none', mockup: el.mockup, src: el.poster ?? '' }}
        library={library}
        onPick={setDevice}
        what="page"
      />
      <Pop
        icon={busy === 'still' || busy === 'picture' ? <Loader2 size={14} className="spin" /> : <Camera size={14} />}
        label={busy === 'still' ? 'Picturing…' : 'Picture'}
        name="Preview picture"
        title="The picture shown in the editor, the PDF and before the audience tries it"
        on={!!el.poster}
      >
        <button type="button" className="tool-btn" disabled={busy !== null || !info?.src} onClick={() => void changeAndShoot(el)}>
          <RefreshCw size={14} /> Take a new picture of the page
        </button>
        <button
          type="button"
          className="tool-btn"
          disabled={busy !== null}
          onClick={async () => {
            const file = await pickImage();
            if (!file) return;
            setBusy('picture');
            try {
              onChange({ ...el, poster: await imageSrc(file) });
            } catch {
              notify({ title: 'Could not use that picture', message: 'Try another file.' });
            } finally {
              setBusy(null);
            }
          }}
        >
          <ImageUp size={14} /> Use my own picture
        </button>
        {el.poster && (
          <button type="button" className="tool-btn" onClick={() => onChange({ ...el, poster: undefined })}>
            <Trash2 size={14} /> Remove the picture
          </button>
        )}
      </Pop>
      {info?.src && (
        <button type="button" className="tool-btn" onClick={() => setPreview(true)} title="Try it here, full screen (Esc closes)">
          <Eye size={14} /> Preview
        </button>
      )}
      {preview && info && <PageOverlay info={info} el={el} label={sourceLabel} onClose={() => setPreview(false)} />}
    </div>
  );
}

/** Right panel: how it starts when presenting, and the width the page is laid out at. */
export function PageSettings({ el, onChange }: { el: EmbedElement; onChange: (el: DeckElement) => void }) {
  const set = (patch: Partial<EmbedElement>) => {
    const next = { ...el, ...patch };
    (Object.keys(patch) as (keyof EmbedElement)[]).forEach((k) => next[k] === undefined && delete next[k]);
    onChange(next);
  };
  const startLive = el.start ? el.start === 'live' : !el.poster;
  return (
    <>
      <div className="seg-mini page-start" role="radiogroup" aria-label="When presenting">
        <button type="button" className={startLive ? '' : 'on'} onClick={() => set({ start: 'click' })} title="Its picture, with a Try it button: the deck’s keys keep working">
          Picture, then Try it
        </button>
        <button type="button" className={startLive ? 'on' : ''} onClick={() => set({ start: 'live' })} title="Running as soon as the slide shows">
          Live from the start
        </button>
      </div>
      <label className="pop-range page-width">
        <span>Page width</span>
        <select
          className="field"
          value={el.viewport ?? ''}
          onChange={(e) => set({ viewport: e.target.value ? Number(e.target.value) : undefined })}
          aria-label="Page width"
        >
          <option value="">Auto (from the device)</option>
          <option value="1440">Desktop · 1440</option>
          <option value="1280">Laptop · 1280</option>
          <option value="820">Tablet · 820</option>
          <option value="390">Phone · 390</option>
        </select>
      </label>
    </>
  );
}
