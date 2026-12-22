'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Image as ImageIcon, Maximize2, MousePointerClick, X } from 'lucide-react';
import { pageViewport, type EmbedElement, type EmbedInfo } from '@pm-deck/shared';
import { useSlide } from './context';
import { Selectable, cls } from './elements';
import { Mockup } from './Mockup';

/**
 * What a page may do in its frame. An uploaded design runs without the app's origin (its files are also served
 * with a sandbox policy); Figma and other sites keep their own origin, which they need to work.
 */
export const pageSandbox = (info: EmbedInfo) =>
  info.provider === 'site'
    ? 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-pointer-lock allow-presentation allow-downloads'
    : 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-presentation';

const ALLOW = 'autoplay; fullscreen; clipboard-write; encrypted-media; picture-in-picture';

/**
 * The page on its screen: the preview picture, or (live) the page laid out at the device's width and scaled
 * into the screen, so a laptop shows the desktop layout and a phone the mobile one.
 */
function PageScreen({
  info,
  el,
  live,
  label,
}: {
  info: EmbedInfo;
  el: EmbedElement;
  live: boolean;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      // Layout size (before any transform: a photo mockup warps its screen).
      const w = node.offsetWidth;
      const h = node.offsetHeight;
      setSize((s) => (s && s.w === w && s.h === h ? s : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);
  const vw = pageViewport(el, info.provider);
  const k = size && vw ? size.w / vw : 1;
  const frameStyle: CSSProperties | undefined =
    size && vw
      ? { width: vw, height: Math.round(size.h / k), transform: `scale(${k})`, transformOrigin: '0 0' }
      : undefined;
  return (
    <div className="page-screen" ref={ref}>
      {live && size ? (
        <iframe
          src={info.src}
          title={label}
          className="page-frame"
          style={frameStyle}
          allow={ALLOW}
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox={pageSandbox(info)}
        />
      ) : el.poster ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={el.poster} alt={label} className="page-poster" draggable={false} />
      ) : (
        <span className="page-blank">
          <ImageIcon size={18} />
          <span>{label}</span>
        </span>
      )}
    </div>
  );
}

/**
 * A page, a Figma prototype or an uploaded HTML design on a slide, in its device. The editor and thumbnails show
 * its preview picture; presenting shows the picture with "Try it" (the deck's keys and clicks keep working until
 * the audience chooses to use it), or runs it from the start (`start: 'live'`). "Full screen" opens it over
 * everything.
 */
export function PageEmbed({
  p,
  el,
  info,
  className,
  style,
}: {
  p: string;
  el: EmbedElement;
  info: EmbedInfo;
  className?: string;
  style?: CSSProperties;
}) {
  const ctx = useSlide();
  const canPlay = !ctx.editable && !ctx.still && !!info.src;
  const [tried, setTried] = useState(false);
  const [full, setFull] = useState(false);
  // Unset: try-first when there's a picture to show, otherwise live (older embeds had no picture).
  const startLive = el.start ? el.start === 'live' : !el.poster;
  const live = canPlay && (startLive || tried);
  const frame = el.frame ?? 'none';
  const device = frame !== 'none';
  const label = el.site ? el.site.name : info.label;
  const screen = <PageScreen info={info} el={el} live={live} label={label} />;
  // Buttons on a slide being presented must not also move the deck on.
  const own = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    fn();
  };
  return (
    <Selectable p={p} el={el} className={cls('el-embed el-page', device && 'has-device', live && 'is-live', className)} style={style}>
      {device ? (
        <Mockup frame={frame} scene={el.mockup} src={el.poster ?? ''} alt={label} content={screen} />
      ) : (
        <div className="page-box">{screen}</div>
      )}
      {ctx.editable && (
        <span className="embed-tag page-tag">
          {info.label}
          <em> · try it when presenting</em>
        </span>
      )}
      {canPlay && (
        <span className="page-acts" onPointerDown={(e) => e.stopPropagation()}>
          {!live && (
            <button type="button" className="page-try" onClick={own(() => setTried(true))}>
              <MousePointerClick size={14} /> Try it
            </button>
          )}
          <button type="button" className="page-full" onClick={own(() => setFull(true))} title="Open full screen" aria-label="Open full screen">
            <Maximize2 size={14} />
          </button>
        </span>
      )}
      {full && <PageOverlay info={info} el={el} label={label} onClose={() => setFull(false)} />}
    </Selectable>
  );
}

/**
 * The page over the whole window (presenting, the client's player, or Preview in the editor): a phone-width
 * column for phone designs, the full window otherwise. Esc or × closes it; the deck's keys wait until then.
 */
export function PageOverlay({
  info,
  el,
  label,
  onClose,
}: {
  info: EmbedInfo;
  el: EmbedElement;
  label: string;
  onClose: () => void;
}) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    // Capture, before the deck's own keys (next slide, leave presenting…).
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
      if (['Escape', 'ArrowRight', 'ArrowLeft', ' ', 'Enter', 'PageDown', 'PageUp', 'Home', 'End', 'f'].includes(e.key)) {
        e.stopPropagation();
        if (e.key === 'Escape') e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  const vw = pageViewport(el, info.provider);
  const narrow = !!vw && vw <= 500;
  return createPortal(
    <div className="page-overlay" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
      <div className="page-overlay-bar">
        <span className="page-overlay-name">{label}</span>
        <a className="page-overlay-btn" href={el.site || !el.url ? info.src : el.url} target="_blank" rel="noreferrer" title="Open in a new tab">
          <ExternalLink size={15} /> New tab
        </a>
        <button type="button" className="page-overlay-btn" onClick={onClose} aria-label="Close (Esc)" title="Close (Esc)">
          <X size={16} />
        </button>
      </div>
      <div className={cls('page-overlay-stage', narrow && 'is-narrow')} style={narrow ? ({ '--pw': `${vw}px` } as CSSProperties) : undefined}>
        <iframe
          src={info.src}
          title={label}
          className="page-overlay-frame"
          allow={ALLOW}
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox={pageSandbox(info)}
        />
      </div>
    </div>,
    document.body,
  );
}
