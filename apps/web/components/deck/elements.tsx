'use client';

import { useRef, useState } from 'react';
import { Chart, Embed, Table } from './dataElements';
import { Widget } from './Widget';
import type {
  ClipboardEvent,
  CSSProperties,
  ElementType,
  FocusEvent,
  KeyboardEvent,
  MouseEvent,
  PointerEvent,
  ReactNode,
} from 'react';
import {
  Clock,
  Code2,
  Database,
  Gauge,
  Globe,
  Layers,
  LayoutTemplate,
  Mail,
  MapPin,
  PenTool,
  Phone,
  Search,
  Shield,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Trophy,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { FREE_KEY, SHAPE_POINTS, linkedLogo, logoSrc, fillTokens, fontFamily, hasFormatting, richFor, richText, sanitizeRich, textOn } from '@pm-deck/shared';
import type {
  ButtonElement,
  DeckElement,
  ElementBox,
  IconElement,
  IconName,
  ImageElement,
  LineArtElement,
  MockupFrame,
  ShapeElement,
  TextElement,
  TextStyle,
} from '@pm-deck/shared';
import { useSlide } from './context';
import { LineArt } from './LineArt';
import { Mockup, cropStyle } from './Mockup';
import { slideTheme } from './theme';
import { imageSrc, pickImage } from '@/lib/images';

export const cls = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ');

export const ICONS: Record<IconName, LucideIcon> = {
  clock: Clock,
  zap: Zap,
  trophy: Trophy,
  smartphone: Smartphone,
  shield: Shield,
  layers: Layers,
  code: Code2,
  database: Database,
  'shopping-cart': ShoppingCart,
  globe: Globe,
  sparkles: Sparkles,
  gauge: Gauge,
  layout: LayoutTemplate,
  'pen-tool': PenTool,
  search: Search,
  users: Users,
  mail: Mail,
  phone: Phone,
  'map-pin': MapPin,
};

// ---------- Free placement ----------

/**
 * CSS for an element's box. Every var is set (not only the changed ones) so a boxed element
 * never inherits its parent's offsets. The stylesheet applies them only at slide widths where
 * the template layout holds (container query), so phones keep the plain layout.
 */
export function boxProps(box: ElementBox | undefined): {
  style: CSSProperties;
  className: string;
} {
  if (!box) return { style: {}, className: '' };
  const v: Record<string, string | number> = {
    '--bx': `${box.x ?? 0}cqw`,
    '--by': `${box.y ?? 0}cqh`,
    '--br': `${box.rotate ?? 0}deg`,
    '--bs': box.scale ?? 1,
    '--bz': box.z ?? 0,
    '--bo': box.opacity ?? 1,
    // reading order on phones, where free elements stack: top to bottom, then left to right
    '--bord': Math.round((box.y ?? 0) * 10) * 1000 + Math.round((box.x ?? 0) * 10),
  };
  if (box.w !== undefined) v['--bw'] = `${box.w}cqw`;
  if (box.h !== undefined) v['--bh'] = `${box.h}cqh`;
  // where it sits across the slide, so phones (where free elements stack) keep it centered / to the right
  const mid = box.w !== undefined ? (box.x ?? 0) + box.w / 2 : undefined;
  return {
    style: v as CSSProperties,
    className: cls(
      'has-box',
      mid !== undefined && Math.abs(mid - 50) <= 8 && 'bx-center',
      mid !== undefined && mid > 66 && (box.x ?? 0) > 40 && 'bx-right',
      box.w !== undefined && 'has-bw',
      box.h !== undefined && 'has-bh',
      box.scale !== undefined && 'has-bs',
      box.z !== undefined && 'has-bz',
      box.opacity !== undefined && 'has-bo',
    ),
  };
}

// ---------- Element settings shared by every kind ----------

type Ctx = ReturnType<typeof useSlide>;

/**
 * Classes and CSS for what every element can carry besides its content: switched off (a ghost while
 * editing), desktop / phone only, animation while presenting, lock, multi-selection.
 */
function metaProps(el: DeckElement, ctx: Ctx, p: string): { className: string; style: CSSProperties; gone: boolean } {
  const gone = !ctx.editable && !!el.hidden;
  const style: Record<string, string> = {};
  const a = el.anim;
  const animating = ctx.animate && !!a;
  if (animating) {
    if (a.delay) style['--ad'] = `${a.delay}s`;
    if (a.duration) style['--adur'] = `${a.duration}s`;
  }
  return {
    gone,
    style: style as CSSProperties,
    className: cls(
      ctx.editable && el.hidden && 'el-off',
      el.show && `show-${el.show}`,
      el.lock && 'is-locked',
      ctx.editable && a && 'has-anim',
      animating && `anim anim-${a.kind}`,
      animating && (a.step ?? 0) > ctx.step && 'anim-wait',
      ctx.multi.includes(p) && 'is-multi',
      ctx.ai?.paths.includes(p) && (ctx.ai.done ? 'is-ai-done' : 'is-ai-working'),
    ),
  };
}

/** Presenting: an element with a link opens it (a web address in a new tab, or another slide). */
function linked(el: DeckElement, ctx: Ctx, node: ReactNode): ReactNode {
  if (ctx.editable || !el.link) return node;
  const internal = el.link.startsWith('#slide:') ? el.link.slice(7) : null;
  if (internal)
    return (
      <a
        className="el-link"
        href={`#${internal}`}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          ctx.goTo(internal);
        }}
      >
        {node}
      </a>
    );
  return (
    <a className="el-link" href={el.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
      {node}
    </a>
  );
}

/** Wrapper that makes a non-text element clickable / selectable / movable in edit mode. */
export function Selectable({
  p,
  el,
  children,
  className,
  style,
}: {
  p: string;
  el: DeckElement;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const ctx = useSlide();
  const b = boxProps(el.box);
  const m = metaProps(el, ctx, p);
  if (m.gone) return null;
  const css = { ...style, ...m.style, ...b.style };
  if (!ctx.editable)
    return linked(
      el,
      ctx,
      <span className={cls(className, b.className, m.className)} style={css}>
        {children}
      </span>,
    );
  const onClick = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    ctx.select(p, e.shiftKey);
  };
  return (
    <span
      className={cls(className, b.className, m.className, 'editable', ctx.selectedPath === p && 'is-selected')}
      style={css}
      data-path={p}
      onPointerDown={(e) => ctx.grab(e, p)}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && ctx.select(p)}
    >
      {children}
    </span>
  );
}

// ---------- Text ----------

/** Turn per-element overrides into CSS. Size uses --ts, which the stylesheet multiplies into every text size. */
export function textStyle(st: TextStyle | undefined): {
  style: CSSProperties;
  className: string;
} {
  if (!st) return { style: {}, className: '' };
  const style: CSSProperties = {};
  const v = style as Record<string, string | number>;
  if (st.scale && st.scale !== 1) v['--ts'] = st.scale;
  if (st.size) v['--fz'] = `${st.size}cqw`;
  if (st.stretch) style.fontStretch = `${st.stretch}%`;
  if (st.color) {
    v['--tc'] = st.color;
    v['--tc-end'] = `color-mix(in srgb, ${st.color} 45%, transparent)`;
  }
  if (st.weight) style.fontWeight = st.weight;
  if (st.italic) style.fontStyle = 'italic';
  if (st.upper !== undefined) style.textTransform = st.upper ? 'uppercase' : 'none';
  const family = fontFamily(st.font);
  if (family) style.fontFamily = family;
  if (st.align) style.textAlign = st.align;
  if (st.tracking !== undefined) style.letterSpacing = `${st.tracking}em`;
  if (st.leading !== undefined) style.lineHeight = st.leading;
  if (st.measure !== undefined) style.maxWidth = `${st.measure}ch`;
  // Effects. Shadows are drop-shadow filters (they also work on gradient text); sizes in em follow the text size.
  /** 'accent' / 'fg' follow the slide's colors. */
  const col = (c: string | undefined) => (c === 'accent' ? 'var(--accent)' : c === 'fg' ? 'var(--fg)' : c);
  if (st.shadow) {
    const c = col(st.shadowColor);
    const fx: Record<string, string> = {
      soft: `drop-shadow(0 0.04em 0.14em ${c ?? 'rgba(0,0,0,.45)'})`,
      lift: `drop-shadow(0 0.08em 0.06em ${c ?? 'rgba(0,0,0,.35)'}) drop-shadow(0 0.25em 0.4em ${c ?? 'rgba(0,0,0,.3)'})`,
      hard: `drop-shadow(0.05em 0.05em 0 ${c ?? 'rgba(0,0,0,.85)'})`,
      glow: `drop-shadow(0 0 0.22em ${c ?? 'color-mix(in srgb, currentColor 70%, transparent)'})`,
      neon: `drop-shadow(0 0 0.04em ${c ?? 'currentColor'}) drop-shadow(0 0 0.18em ${c ?? 'currentColor'}) drop-shadow(0 0 0.5em ${c ?? 'currentColor'})`,
    };
    if (fx[st.shadow]) style.filter = fx[st.shadow];
  }
  if (st.outline) {
    v['WebkitTextStroke'] = `${st.outline}em ${col(st.outlineColor) ?? 'currentColor'}`;
    v['paintOrder'] = 'stroke fill';
  }
  if (st.highlight) {
    v['--hl'] = col(st.highlight)!;
  }
  return {
    style,
    className: cls(
      st.color && 't-colored',
      !!st.size && 't-sized',
      st.gradient === true && 't-grad-on',
      st.gradient === false && 't-grad-off',
      !!st.outline && st.hollow && 't-hollow',
      st.highlight && 't-hl',
    ),
  };
}

const escaped = (vars: Record<string, string | number | undefined>) =>
  Object.fromEntries(
    Object.entries(vars).map(([k, v]) => [
      k,
      v === undefined ? v : String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    ]),
  );

/**
 * "We Design For Impact" → "We" / "Design" / "For ——— Impact": one word per line,
 * with the last two words and the line kept together.
 */
function withLine(value: string): ReactNode {
  const words = value.trim().split(/\s+/);
  if (words.length < 2) return value;
  const last = words.pop()!;
  const prev = words.pop()!;
  return (
    <>
      {words.map((w, i) => (
        <span key={i}>
          {w}
          <br />
        </span>
      ))}
      <span className="t-line-group">
        {prev} <span className="t-line" contentEditable={false} aria-hidden /> {last}
      </span>
    </>
  );
}

export function T({
  p,
  as,
  className,
  lineBeforeLast,
  inner,
  vars,
}: {
  p: string;
  as?: ElementType;
  className?: string;
  /** Values for `{tokens}` in the text besides the slide's own ({client}, {n}), e.g. {i} for an item number. */
  vars?: Record<string, string | number | undefined>;
  /** Draw a horizontal line before the last word (decoration only; not part of the text). */
  lineBeforeLast?: boolean;
  /** Text inside another element (a shape): clicks and drags go to that element; only typing is its own. */
  inner?: boolean;
}) {
  const ctx = useSlide();
  const el = ctx.get<TextElement>(p);
  /** Esc: leave typing without saving; the remount (nonce) restores the text. */
  const cancelled = useRef(false);
  const [nonce, setNonce] = useState(0);
  if (!el || el.kind !== 'text') return null;
  const Tag: ElementType = as ?? 'p';
  const custom = textStyle(el.style);
  const b = boxProps(el.box);
  const m = metaProps(el, ctx, p);
  if (m.gone) return null;
  const base = cls('t', `t-${el.role}`, className, custom.className, b.className, m.className);
  const style = { ...custom.style, ...m.style, ...b.style };
  // {tokens} (decorations: client name, slide number…) show their values.
  const tokens = vars ? { ...ctx.vars, ...vars } : ctx.vars;
  const shown = fillTokens(el.value, tokens);
  // Formatted part-of-text (bold word, highlight…) renders as sanitized HTML; plain text otherwise.
  const rich = richFor(el);
  const html = rich && rich.includes('{') ? fillTokens(rich, escaped(tokens)) : rich;
  const body = html
    ? { dangerouslySetInnerHTML: { __html: html } }
    : { children: lineBeforeLast ? withLine(shown) : shown };

  if (!ctx.editable) return linked(el, ctx, <Tag className={base} style={style} {...body} />);
  const locked = !!el.lock;

  const commit = (node: HTMLElement) => {
    ctx.setEditing(null);
    if (cancelled.current) {
      cancelled.current = false;
      setNonce((n) => n + 1);
      return;
    }
    const copy = node.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('.t-line').forEach((n) => n.remove());
    let rich = sanitizeRich(copy.innerHTML.replace(/\u00a0|&nbsp;/g, ' '));
    // The title's one-word-per-line breaks are decoration, not typed line breaks.
    if (lineBeforeLast) rich = rich.replace(/<br>/g, ' ');
    let value = richText(rich).trim();
    if (lineBeforeLast) value = value.replace(/\s+/g, ' ');
    // Text with tokens left as it was shown keeps its tokens (so it keeps following the deck).
    if (shown !== el.value && value === shown.trim() && !hasFormatting(rich)) return;
    const next: TextElement = { ...el, value };
    if (hasFormatting(rich)) next.rich = rich.trim();
    else delete next.rich;
    if (value !== el.value || next.rich !== el.rich) ctx.update(p, next);
  };
  const editing = ctx.editingPath === p;
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      cancelled.current = true;
      e.currentTarget.blur();
    } else if (e.key === 'Enter' && e.shiftKey && !lineBeforeLast) {
      // Shift+Enter = a line break, in any text.
      e.preventDefault();
      document.execCommand('insertLineBreak');
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.currentTarget.blur();
    }
  };

  return (
    <Tag
      // Remount when the text changes from outside (AI edit, undo, discard) so the DOM resets.
      key={`${el.value}|${el.rich ?? ''}|${nonce}`}
      className={cls(base, 'editable', ctx.selectedPath === p && 'is-selected', editing && 'is-typing')}
      style={style}
      data-path={p}
      // Canva-style: one click selects (and drags), double-click types.
      contentEditable={editing}
      suppressContentEditableWarning
      spellCheck={editing}
      tabIndex={inner ? -1 : 0}
      onPointerDown={(e: PointerEvent<HTMLElement>) => {
        if (editing) e.stopPropagation();
        else if (!inner) ctx.grab(e, p);
      }}
      onClick={(e: MouseEvent) => {
        if (inner) {
          if (editing) e.stopPropagation();
          return;
        }
        e.stopPropagation();
        ctx.select(p, e.shiftKey);
      }}
      onDoubleClick={(e: MouseEvent) => {
        if (inner) return;
        e.stopPropagation();
        if (!editing && !locked) ctx.setEditing(p, { x: e.clientX, y: e.clientY });
      }}
      onFocus={() => !inner && ctx.selectedPath !== p && !ctx.multi.includes(p) && ctx.select(p)}
      onBlur={(e: FocusEvent<HTMLElement>) => editing && commit(e.currentTarget)}
      onKeyDown={(e: KeyboardEvent<HTMLElement>) => {
        if (editing) onKeyDown(e);
        else if (e.key === 'Enter' && !locked && !inner) {
          e.preventDefault();
          ctx.setEditing(p);
        }
      }}
      onPaste={(e: ClipboardEvent<HTMLElement>) => {
        e.preventDefault();
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
      }}
      {...body}
    />
  );
}

// ---------- Image (always shown inside a device mockup) ----------

export function Img({
  p,
  className,
  label,
  frame,
}: {
  p: string;
  className?: string;
  label?: string;
  /** Overrides the picture's own frame (a slide-wide choice). */
  frame?: MockupFrame;
}) {
  const ctx = useSlide();
  const el = ctx.get<ImageElement>(p);
  if (!el || el.kind !== 'image') return null;
  // An empty, frameless picture is only a placeholder for the editor: the audience never sees it.
  if (!ctx.editable && !el.src && (frame ?? el.frame) === 'none') return null;
  // A logo from the library: the version made for this page's tone (none for dark pages: the light one, in white).
  const logo = linkedLogo(el);
  const tone = logo ? slideTheme(ctx.deck, ctx.slide).tone : 'light';
  const src = logo ? logoSrc(el, tone) : el.src;
  const whiten = !!logo && tone === 'dark' && !logo.onDark;
  const blacken = !!logo && tone === 'light' && !logo.onLight;
  return (
    <Selectable p={p} el={el} className={cls('el-image', className, el.fx && 'has-fx', !el.src && 'is-empty', logo && 'is-logo', whiten && 'is-logo-white', blacken && 'is-logo-black')}>
      <Mockup frame={frame ?? el.frame} scene={el.mockup} screens={el.screens} look={el.mockupLook} flipX={el.flipX} flipY={el.flipY} src={src} alt={el.alt} label={label ?? el.alt} crop={el.crop} fx={el.fx} />
    </Selectable>
  );
}

/** Image slot that only shows when it has a picture; in edit mode it offers an "add" button. */
export function OptImg({ p, className, addLabel = 'Add image' }: { p: string; className?: string; addLabel?: string }) {
  const ctx = useSlide();
  const el = ctx.get<ImageElement>(p);
  const [busy, setBusy] = useState(false);
  if (el?.kind === 'image' && el.src) return <Img p={p} className={className} />;
  if (!ctx.editable) return null;
  return (
    <button
      type="button"
      className={cls('add-img', ctx.selectedPath === p && 'is-selected', busy && 'is-busy')}
      disabled={busy}
      onClick={(e) => {
        e.stopPropagation();
        const blank: ImageElement = el?.kind === 'image' ? el : { kind: 'image', src: '', alt: '', frame: 'none' };
        if (!el) ctx.update(p, blank);
        ctx.select(p);
        // Straight to the file picker: the picture lands in this slot.
        void pickImage().then(async (file) => {
          if (!file) return;
          setBusy(true);
          try {
            ctx.update(p, { ...blank, src: await imageSrc(file), crop: undefined });
          } finally {
            setBusy(false);
          }
        });
      }}
    >
      {busy ? 'Uploading…' : `+ ${addLabel}`}
    </button>
  );
}

// ---------- Button ----------

export function Btn({ p, className }: { p: string; className?: string }) {
  const ctx = useSlide();
  const el = ctx.get<ButtonElement>(p);
  if (!el || el.kind !== 'button') return null;
  if (!ctx.editable) {
    const b = boxProps(el.box);
    const m = metaProps(el, ctx, p);
    if (m.gone) return null;
    return (
      <a
        className={cls('deck-btn', className, b.className, m.className)}
        style={{ ...m.style, ...b.style }}
        href={el.href}
        target="_blank"
        rel="noreferrer"
      >
        {el.label}
        <span aria-hidden>→</span>
      </a>
    );
  }
  return (
    <Selectable p={p} el={el} className={cls('deck-btn', className)}>
      {el.label}
      <span aria-hidden>→</span>
    </Selectable>
  );
}

// ---------- Icon ----------

export function Ico({ p, className, size = 28 }: { p: string; className?: string; size?: number }) {
  const ctx = useSlide();
  const el = ctx.get<IconElement>(p);
  if (!el || el.kind !== 'icon') return null;
  const Icon = ICONS[el.name] ?? Sparkles;
  return (
    <Selectable p={p} el={el} className={cls('el-icon', el.src && 'has-src', className)}>
      {el.src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={el.src} alt="" className="icon-img" style={{ maxWidth: size * 1.6, maxHeight: size * 1.6 }} />
      ) : (
        <Icon size={size} strokeWidth={1.4} aria-hidden />
      )}
    </Selectable>
  );
}

// ---------- Line art ----------

export function Art({ p, className }: { p: string; className?: string }) {
  const ctx = useSlide();
  const el = ctx.get<LineArtElement>(p);
  if (!el || el.kind !== 'lineart') return null;
  return (
    <Selectable p={p} el={el} className={cls('el-lineart', className)}>
      <LineArt
        name={el.name}
        art={el.art}
        line={el.colors?.line ?? ctx.deck.theme.artColors?.line}
        accent={el.colors?.accent ?? ctx.deck.theme.artColors?.accent}
        weight={el.weight ?? ctx.deck.theme.artColors?.weight}
      />
    </Selectable>
  );
}

// ---------- Shape (Insert → Shape) ----------

export const shapeColor = (c: string | undefined) =>
  c === 'accent' ? 'var(--accent)' : c === 'fg' ? 'var(--fg)' : c || 'transparent';

export function Shape({ p, className }: { p: string; className?: string }) {
  const ctx = useSlide();
  const el = ctx.get<ShapeElement>(p);
  if (!el || el.kind !== 'shape') return null;
  const style: Record<string, string> = { '--sf': shapeColor(el.fill) };
  if (el.stroke) style['--ss'] = shapeColor(el.stroke);
  if (el.strokeW) style['--sw'] = `${(el.strokeW / 12.8).toFixed(3)}cqw`;
  if (el.radius !== undefined) style['--sr'] = `${el.radius}cqw`;
  // Text in the shape: readable on its fill unless the PM picks a color.
  style['--ink'] = el.image?.src
    ? '#fff'
    : !el.fill
      ? 'var(--fg)'
      : el.fill.startsWith('#')
        ? textOn(el.fill)
        : 'var(--bg)';
  const textPath = `${p}.text`;
  const withText = el.shape !== 'line' && (!!el.text?.value || ctx.editingPath === textPath);
  const pts = SHAPE_POINTS[el.shape];
  const pic = el.image?.src && el.shape !== 'line' ? el.image : undefined;
  return (
    <Selectable
      p={p}
      el={el}
      className={cls(
        'el-shape',
        `shape-${el.shape}`,
        pts && 'shape-poly',
        pic && 'has-pic',
        withText && 'has-text',
        className,
      )}
      style={style as CSSProperties}
    >
      {pts ? (
        <>
          {pic && (
            <span className="shape-fill" style={{ clipPath: `polygon(${pts.map(([x, y]) => `${x}% ${y}%`).join(',')})` }}>
              <ShapePic pic={pic} />
            </span>
          )}
          <svg className="shape-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <polygon points={pts.map((q) => q.join(',')).join(' ')} vectorEffect="non-scaling-stroke" />
          </svg>
        </>
      ) : (
        <span className="shape-fill">{pic && <ShapePic pic={pic} />}</span>
      )}
      {withText && <T p={textPath} inner className="shape-text" />}
    </Selectable>
  );
}

function ShapePic({ pic }: { pic: NonNullable<ShapeElement['image']> }) {
  const at = pic.crop ? `${(pic.crop.x * 100).toFixed(2)}% ${(pic.crop.y * 100).toFixed(2)}%` : '50% 50%';
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={pic.src}
      alt={pic.alt ?? ''}
      className="shape-img"
      draggable={false}
      style={{ objectPosition: at, ...cropStyle(pic.crop) }}
    />
  );
}

// ---------- Template decorations (content key `deco`, see decor.ts) ----------

/**
 * A logo slot: the template's own drawing (`children`: the COdesign mark, the client lockup) until the PM
 * puts a picture in it; removing the picture brings the template drawing back. Resized by scale.
 */
export function Mark({ p, className, children }: { p: string; className?: string; children: ReactNode }) {
  const ctx = useSlide();
  const el = ctx.get<ImageElement>(p);
  if (!el || el.kind !== 'image') return <span className={className}>{children}</span>;
  return (
    <Selectable p={p} el={el} className={cls('deco-mark', className, el.src && 'has-pic', el.fx && 'has-fx')}>
      {el.src ? (
        <Mockup frame={el.frame} scene={el.mockup} screens={el.screens} look={el.mockupLook} flipX={el.flipX} flipY={el.flipY} src={el.src} alt={el.alt} label={el.alt} crop={el.crop} fx={el.fx} />
      ) : (
        children
      )}
    </Selectable>
  );
}

/** A rule, dash or dot drawn by the template: its CSS look until the PM gives it a fill or an outline. */
export function DecoShape({ p, className }: { p: string; className?: string }) {
  const ctx = useSlide();
  const el = ctx.get<ShapeElement>(p);
  if (!el || el.kind !== 'shape') return <span className={className} />;
  const style: CSSProperties = {};
  if (el.fill) style.background = shapeColor(el.fill);
  if (el.stroke) style.boxShadow = `inset 0 0 0 ${el.strokeW ? (el.strokeW / 12.8).toFixed(3) + 'cqw' : '1px'} ${shapeColor(el.stroke)}`;
  if (el.radius !== undefined) style.borderRadius = `${el.radius}cqw`;
  return <Selectable p={p} el={el} className={cls('deco-shape', className)} style={style} />;
}

// ---------- Free elements (Insert menu) ----------

/** Elements placed freely on the slide, on top of the template: positioned from the slide's top-left by their box. */
export function FreeLayer() {
  const ctx = useSlide();
  const list = ctx.get<DeckElement[]>(FREE_KEY) as DeckElement[] | undefined;
  if (!Array.isArray(list) || !list.length) return null;
  return (
    <div className="free-layer">
      {list.map((el, i) => {
        const p = `${FREE_KEY}.${i}`;
        switch (el?.kind) {
          case 'text':
            return <T key={i} p={p} className="free-el" />;
          case 'image':
            return <Img key={i} p={p} className="free-el" />;
          case 'icon':
            return <Ico key={i} p={p} className="free-el" size={40} />;
          case 'shape':
            return <Shape key={i} p={p} className="free-el" />;
          case 'lineart':
            return <Art key={i} p={p} className="free-el" />;
          case 'button':
            return <Btn key={i} p={p} className="free-el" />;
          case 'table':
            return <Table key={i} p={p} className="free-el" />;
          case 'chart':
            return <Chart key={i} p={p} className="free-el" />;
          case 'embed':
            return <Embed key={i} p={p} className="free-el" />;
          case 'widget':
            return <Widget key={i} p={p} className="free-el" />;
          default:
            return null;
        }
      })}
    </div>
  );
}
