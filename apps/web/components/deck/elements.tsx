'use client';

import { useRef, useState } from 'react';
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
  PenTool,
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
import { hasFormatting, richFor, richText, sanitizeRich } from '@pm-deck/shared';
import type {
  ButtonElement,
  ElementBox,
  IconElement,
  IconName,
  ImageElement,
  LineArtElement,
  MockupFrame,
  TextElement,
  TextStyle,
} from '@pm-deck/shared';
import { useSlide } from './context';
import { LineArt } from './LineArt';
import { Mockup } from './Mockup';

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
  };
  if (box.w !== undefined) v['--bw'] = `${box.w}cqw`;
  return {
    style: v as CSSProperties,
    className: cls(
      'has-box',
      box.w !== undefined && 'has-bw',
      box.scale !== undefined && 'has-bs',
      box.z !== undefined && 'has-bz',
      box.opacity !== undefined && 'has-bo',
    ),
  };
}

/** Wrapper that makes a non-text element clickable / selectable / movable in edit mode. */
function Selectable({
  p,
  box,
  children,
  className,
}: {
  p: string;
  box?: ElementBox;
  children: ReactNode;
  className?: string;
}) {
  const ctx = useSlide();
  const b = boxProps(box);
  if (!ctx.editable)
    return (
      <span className={cls(className, b.className)} style={b.style}>
        {children}
      </span>
    );
  const onClick = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    ctx.select(p);
  };
  return (
    <span
      className={cls(className, b.className, 'editable', ctx.selectedPath === p && 'is-selected')}
      style={b.style}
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
  if (st.color) {
    v['--tc'] = st.color;
    v['--tc-end'] = `color-mix(in srgb, ${st.color} 45%, transparent)`;
  }
  if (st.weight) style.fontWeight = st.weight;
  if (st.italic) style.fontStyle = 'italic';
  if (st.upper !== undefined) style.textTransform = st.upper ? 'uppercase' : 'none';
  if (st.font) style.fontFamily = st.font === 'display' ? 'var(--font-display)' : 'var(--font-ui)';
  if (st.align) style.textAlign = st.align;
  return {
    style,
    className: cls(st.color && 't-colored', st.gradient === true && 't-grad-on', st.gradient === false && 't-grad-off'),
  };
}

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
}: {
  p: string;
  as?: ElementType;
  className?: string;
  /** Draw a horizontal line before the last word (decoration only; not part of the text). */
  lineBeforeLast?: boolean;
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
  const base = cls('t', `t-${el.role}`, className, custom.className, b.className);
  const style = { ...custom.style, ...b.style };
  // Formatted part-of-text (bold word, highlight…) renders as sanitized HTML; plain text otherwise.
  const html = richFor(el);
  const body = html
    ? { dangerouslySetInnerHTML: { __html: html } }
    : { children: lineBeforeLast ? withLine(el.value) : el.value };

  if (!ctx.editable) return <Tag className={base} style={style} {...body} />;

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
    } else if (e.key === 'Enter' && (el.role !== 'body' || !e.shiftKey)) {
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
      tabIndex={0}
      onPointerDown={(e: PointerEvent<HTMLElement>) => !editing && ctx.grab(e, p)}
      onClick={(e: MouseEvent) => {
        e.stopPropagation();
        ctx.select(p);
      }}
      onDoubleClick={(e: MouseEvent) => {
        e.stopPropagation();
        if (!editing) ctx.setEditing(p, { x: e.clientX, y: e.clientY });
      }}
      onFocus={() => ctx.select(p)}
      onBlur={(e: FocusEvent<HTMLElement>) => editing && commit(e.currentTarget)}
      onKeyDown={(e: KeyboardEvent<HTMLElement>) => {
        if (editing) onKeyDown(e);
        else if (e.key === 'Enter') {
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
  return (
    <Selectable p={p} box={el.box} className={cls('el-image', className)}>
      <Mockup frame={frame ?? el.frame} src={el.src} alt={el.alt} label={label ?? el.alt} crop={el.crop} />
    </Selectable>
  );
}

/** Image slot that only shows when it has a picture; in edit mode it offers an "add" button. */
export function OptImg({ p, className, addLabel = 'Add image' }: { p: string; className?: string; addLabel?: string }) {
  const ctx = useSlide();
  const el = ctx.get<ImageElement>(p);
  if (el?.kind === 'image' && el.src) return <Img p={p} className={className} />;
  if (!ctx.editable) return null;
  return (
    <button
      type="button"
      className={cls('add-img', ctx.selectedPath === p && 'is-selected')}
      onClick={(e) => {
        e.stopPropagation();
        if (!el) ctx.update(p, { kind: 'image', src: '', alt: '', frame: 'none' });
        ctx.select(p);
      }}
    >
      + {addLabel}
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
    return (
      <a
        className={cls('deck-btn', className, b.className)}
        style={b.style}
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
    <Selectable p={p} box={el.box} className={cls('deck-btn', className)}>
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
    <Selectable p={p} box={el.box} className={cls('el-icon', el.src && 'has-src', className)}>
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
    <Selectable p={p} box={el.box} className={cls('el-lineart', className)}>
      <LineArt name={el.name} />
    </Selectable>
  );
}
