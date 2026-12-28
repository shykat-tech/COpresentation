'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { MousePointerClick } from 'lucide-react';
import { fontById, presetHtml, siteSrc, type Deck, type LivePart, type Slide, type WidgetElement, type WidgetLook } from '@pm-deck/shared';
import { apiBase } from '@/lib/apiBase';
import { widgetFaces } from '@/lib/widgetFonts';
import { useSlide } from './context';
import { Selectable, cls } from './elements';
import { slideTheme } from './theme';

/**
 * Runs first in every widget: takes the fonts the page hands over, and passes the presenter's keys (arrows, page
 * keys, space, Escape) back to the deck, unless the person is typing in the widget or pressing one of its buttons.
 */
const BOOT = `<script>(function(){
addEventListener('message',function(e){if(e.source!==parent)return;var m=e.data;if(!m||m.type!=='co-fonts')return;
(m.faces||[]).forEach(function(f){try{var ff=new FontFace(f.family,f.data,f.desc);document.fonts.add(ff);ff.load()}catch(x){}})});
var K=['ArrowRight','ArrowLeft','ArrowUp','ArrowDown','PageUp','PageDown',' ','Home','End','Escape'];
addEventListener('keydown',function(e){var t=e.target,g=t&&t.tagName;
if(g==='INPUT'||g==='TEXTAREA'||g==='SELECT'||(t&&t.isContentEditable))return;
if(e.key===' '&&(g==='BUTTON'||(t.getAttribute&&t.getAttribute('role')==='button')))return;
if(K.indexOf(e.key)<0)return;e.preventDefault();parent.postMessage({type:'co-key',key:e.key,shiftKey:e.shiftKey},'*')});
})();</script>`;

/** The widget's document with the boot script first (after <head>, so a doctype keeps standards mode). */
export function widgetDoc(html: string): string {
  const head = /<head[^>]*>/i.exec(html);
  if (head) return html.slice(0, head.index + head[0].length) + BOOT + html.slice(head.index + head[0].length);
  const root = /<html[^>]*>/i.exec(html);
  if (root) return html.slice(0, root.index + root[0].length) + BOOT + html.slice(root.index + root[0].length);
  return `<!doctype html><html><head><meta charset="utf-8">${BOOT}</head><body>${html}</body></html>`;
}

/** The slide's colors and fonts, for a built-in widget's document. */
export function widgetLook(deck: Deck, slide: Slide): WidgetLook {
  const t = slideTheme(deck, slide);
  const v = t.vars as Record<string, string>;
  return {
    bg: v['--bg'],
    fg: v['--fg'],
    card: v['--card'],
    accent: v['--accent'],
    brand: v['--brand'],
    tone: t.tone,
    display: fontById(deck.theme.fonts?.display ?? 'poppins')?.family ?? "'Poppins', system-ui, sans-serif",
    body: fontById(deck.theme.fonts?.body ?? 'inter-tight')?.family ?? "'Inter Tight Variable', system-ui, sans-serif",
  };
}

/** The document a widget runs: its own HTML, or its built-in kind made from its data in the slide's look. */
export function widgetSource(el: WidgetElement, deck: Deck, slide: Slide): string {
  return el.preset ? presetHtml(el.preset, widgetLook(deck, slide)) : el.html;
}

/** Tells the file which part to show (its first script reads the frame's name). */
const partName = (p: LivePart) => JSON.stringify({ coLive: p.show });
/** The whole page of the file at its own size, moved so that the part lies in the element's box. */
const partStyle = (p: LivePart, k: number): CSSProperties => ({
  width: p.view.w,
  height: p.view.h,
  transform: `scale(${k}) translate(${-p.crop.x}px, ${-p.crop.y}px)`,
  transformOrigin: '0 0',
  colorScheme: p.dark ? 'dark' : 'normal',
});

/** Width the widget is laid out at, px. */
export const widgetWidth = (el: WidgetElement) => el.live?.crop.w || el.width || Math.round((1280 * (el.box?.w ?? 50)) / 100);

/**
 * Interactive HTML on a slide. Presenting (and the client's file) it runs and takes clicks; in the editor it runs
 * behind a shield so the element can be selected and moved, and a double-click lets the PM try it until another
 * element is selected. Laid out at its own width and scaled into its box.
 */
export function Widget({ p, className }: { p: string; className?: string }) {
  const ctx = useSlide();
  const el = ctx.get<WidgetElement>(p);
  const screen = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const look = el?.kind === 'widget' && el.preset ? JSON.stringify(widgetLook(ctx.deck, ctx.slide)) : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `look` stands for the deck / slide colors it reads
  const html = useMemo(() => (el?.kind === 'widget' ? widgetSource(el, ctx.deck, ctx.slide) : ''), [el, look]);
  const doc = useMemo(() => widgetDoc(html), [html]);
  // A frame whose page declares another color scheme than the frame gets an opaque backdrop: match it.
  const scheme = /color-scheme\s*:\s*dark/i.test(html) ? 'dark' : 'normal';
  const selected = ctx.selectedPath === p;
  const presenting = !ctx.editable && !ctx.still;
  // Trying it in the editor (double-click) uses the slide's typing state: the selection frame lets clicks through.
  const trying = ctx.editable && ctx.editingPath === p;
  // Takes clicks when presenting, or while the PM tries it; thumbnails run it but never take a click.
  const live = presenting || trying;

  useLayoutEffect(() => {
    const node = screen.current;
    if (!node) return;
    const measure = () => {
      const w = node.offsetWidth;
      const h = node.offsetHeight;
      setSize((s) => (s && s.w === w && s.h === h ? s : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  // Keys pressed inside the widget drive the deck (only when presenting: in the editor they'd move the selection).
  useEffect(() => {
    if (!presenting) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const m = e.data as { type?: string; key?: string; shiftKey?: boolean } | null;
      if (m?.type !== 'co-key' || typeof m.key !== 'string') return;
      frame.current?.blur();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: m.key, shiftKey: !!m.shiftKey, bubbles: true }));
    };
    addEventListener('message', onMessage);
    return () => removeEventListener('message', onMessage);
  }, [presenting]);

  // A working part of an imported deck: its picture stands in until the file has come to its slide.
  const part = el?.kind === 'widget' ? el.live : undefined;
  const [ready, setReady] = useState(false);
  const running = !!part && live;
  useEffect(() => {
    setReady(false);
    if (!running) return;
    const onMessage = (e: MessageEvent) => {
      if (e.source === frame.current?.contentWindow && (e.data as { type?: string } | null)?.type === 'co-ready') setReady(true);
    };
    addEventListener('message', onMessage);
    return () => removeEventListener('message', onMessage);
  }, [running, part]);

  if (!el || el.kind !== 'widget') return null;
  const W = widgetWidth(el);
  const k = size && size.w ? size.w / W : 1;
  const frameStyle: CSSProperties | undefined = size
    ? { width: W, height: Math.round(size.h / k), transform: `scale(${k})`, transformOrigin: '0 0', colorScheme: scheme }
    : undefined;
  // Phones: the widget keeps its shape when the slide reflows.
  const ratio = el.box?.w && el.box?.h ? (el.box.w * 16) / (el.box.h * 9) : 16 / 9;
  const sendFonts = () => {
    void widgetFaces(html).then((faces) => {
      if (faces.length) frame.current?.contentWindow?.postMessage({ type: 'co-fonts', faces }, '*');
    });
  };

  return (
    <Selectable
      p={p}
      el={el}
      className={cls('el-widget', live && 'is-live', el.invert && 'is-inverted', className)}
      style={{ '--wg-ar': String(ratio) } as CSSProperties}
    >
      <span className="widget-screen" ref={screen}>
        {part && <img className={cls('widget-poster', ready && 'is-over')} src={part.poster} alt="" draggable={false} />}
        {part && running && size && (
          <iframe
            ref={frame}
            title={el.name || 'Interactive'}
            name={partName(part)}
            className={cls('widget-frame is-part', ready && 'is-ready')}
            style={partStyle(part, k)}
            sandbox="allow-scripts"
            src={siteSrc(apiBase(), part.site)}
          />
        )}
        {!part && size && (
          <iframe
            ref={frame}
            title={el.name || 'Interactive'}
            className="widget-frame"
            style={frameStyle}
            sandbox="allow-scripts"
            srcDoc={doc}
            onLoad={sendFonts}
            tabIndex={live ? 0 : -1}
          />
        )}
      </span>
      {ctx.editable && !trying && (
        <span
          className="widget-shield"
          title="Double-click to try it"
          onDoubleClick={(e) => {
            e.stopPropagation();
            ctx.setEditing(p);
          }}
        >
          {selected && !ctx.still && (
            <span className="widget-hint">
              <MousePointerClick size={13} /> Double-click to try it
            </span>
          )}
        </span>
      )}
    </Selectable>
  );
}
