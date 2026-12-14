'use client';

import type { ClipboardEvent, CSSProperties, ElementType, FocusEvent, KeyboardEvent, MouseEvent, ReactNode } from 'react';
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
import type {
  ButtonElement,
  IconElement,
  IconName,
  ImageElement,
  LineArtElement,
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

/** Wrapper that makes a non-text element clickable / selectable in edit mode. */
function Selectable({ p, children, className }: { p: string; children: ReactNode; className?: string }) {
  const ctx = useSlide();
  if (!ctx.editable) return <span className={className}>{children}</span>;
  const onClick = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    ctx.select(p);
  };
  return (
    <span
      className={cls(className, 'editable', ctx.selectedPath === p && 'is-selected')}
      data-path={p}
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
export function textStyle(st: TextStyle | undefined): { style: CSSProperties; className: string } {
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
  if (!el || el.kind !== 'text') return null;
  const Tag: ElementType = as ?? 'p';
  const custom = textStyle(el.style);
  const base = cls('t', `t-${el.role}`, className, custom.className);

  if (!ctx.editable)
    return (
      <Tag className={base} style={custom.style}>
        {lineBeforeLast ? withLine(el.value) : el.value}
      </Tag>
    );

  const commit = (node: HTMLElement) => {
    let value = node.innerText.replace(/\u00a0/g, ' ').trim();
    if (lineBeforeLast) value = value.replace(/\s+/g, ' ');
    if (value !== el.value) ctx.update(p, { ...el, value });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.currentTarget.innerText = el.value;
      e.currentTarget.blur();
    } else if (e.key === 'Enter' && (el.role !== 'body' || !e.shiftKey)) {
      e.preventDefault();
      e.currentTarget.blur();
    }
  };

  return (
    <Tag
      // Remount when the value changes from outside (AI edit, discard) so the DOM resets.
      key={el.value}
      className={cls(base, 'editable', ctx.selectedPath === p && 'is-selected')}
      style={custom.style}
      data-path={p}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      onClick={(e: MouseEvent) => {
        e.stopPropagation();
        ctx.select(p);
      }}
      onFocus={() => ctx.select(p)}
      onBlur={(e: FocusEvent<HTMLElement>) => commit(e.currentTarget)}
      onKeyDown={onKeyDown}
      onPaste={(e: ClipboardEvent<HTMLElement>) => {
        e.preventDefault();
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
      }}
    >
      {lineBeforeLast ? withLine(el.value) : el.value}
    </Tag>
  );
}

// ---------- Image (always shown inside a device mockup) ----------

export function Img({ p, className, label }: { p: string; className?: string; label?: string }) {
  const ctx = useSlide();
  const el = ctx.get<ImageElement>(p);
  if (!el || el.kind !== 'image') return null;
  return (
    <Selectable p={p} className={cls('el-image', className)}>
      <Mockup frame={el.frame} src={el.src} alt={el.alt} label={label ?? el.alt} />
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
    return (
      <a className={cls('deck-btn', className)} href={el.href} target="_blank" rel="noreferrer">
        {el.label}
        <span aria-hidden>→</span>
      </a>
    );
  }
  return (
    <Selectable p={p} className={cls('deck-btn', className)}>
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
    <Selectable p={p} className={cls('el-icon', el.src && 'has-src', className)}>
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
    <Selectable p={p} className={cls('el-lineart', className)}>
      <LineArt name={el.name} />
    </Selectable>
  );
}
