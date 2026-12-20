'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export type MenuEntry =
  | {
      label: string;
      icon?: ReactNode;
      /** Shortcut shown on the right (display only). */
      kbd?: string;
      onClick: () => void;
      disabled?: boolean;
      danger?: boolean;
      title?: string;
    }
  | 'sep';

/**
 * The canvas's right-click menu: at the pointer, kept inside the window, closed by a click elsewhere,
 * Esc, scrolling or resizing. A portal into <body>, so a zoomed (transformed) canvas can't offset it.
 */
export function CanvasMenu({
  x,
  y,
  title,
  entries,
  onClose,
}: {
  x: number;
  y: number;
  /** Small heading: what the menu acts on. */
  title?: string;
  entries: MenuEntry[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  // Open toward the room there is: flip left / up near the window's edges.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const pad = 8;
    setPos({
      left: x + width + pad > innerWidth ? Math.max(pad, x - width) : x,
      top: y + height + pad > innerHeight ? Math.max(pad, innerHeight - height - pad) : y,
    });
  }, [x, y, entries.length]);

  useEffect(() => {
    const close = () => onClose();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    document.addEventListener('scroll', close, true);
    ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
      document.removeEventListener('scroll', close, true);
    };
  }, [onClose]);

  // Arrow keys move between the items.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    e.stopPropagation();
    const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
    next?.focus();
  };

  // No separators at the start, the end or twice in a row (entries are built conditionally).
  const clean: MenuEntry[] = [];
  for (const e of entries) if (e !== 'sep' || (clean.length && clean[clean.length - 1] !== 'sep')) clean.push(e);
  if (clean[clean.length - 1] === 'sep') clean.pop();

  return createPortal(
    <div
      ref={ref}
      className="menu ctx-menu"
      role="menu"
      style={pos}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={onKeyDown}
    >
      {title && <div className="ctx-title">{title}</div>}
      {clean.map((e, i) =>
        e === 'sep' ? (
          <hr key={`sep${i}`} />
        ) : (
          <button
            key={e.label}
            type="button"
            role="menuitem"
            className={e.danger ? 'danger' : undefined}
            disabled={e.disabled}
            title={e.title}
            onClick={() => {
              onClose();
              e.onClick();
            }}
          >
            <span className="ctx-ico">{e.icon}</span>
            <span className="ctx-label">{e.label}</span>
            {e.kbd && <kbd>{e.kbd}</kbd>}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}
