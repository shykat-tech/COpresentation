'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { canRemoveOption, optionKey, type FieldOption, type OptionKind } from '@pm-deck/shared';
import { refreshOptions, removeOption, useOptions } from '@/lib/options';

type Props = { kind: OptionKind; value?: string; onChange: (value: string) => void } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'list' | 'value' | 'onChange'
>;

const inUse = (o: FieldOption) => `Used by ${o.usedBy}. Change it there first, then you can remove it from this list.`;

/**
 * A text field that offers the values used before (`kind`). A new one is remembered by the API when the form is saved;
 * a typed one that nothing uses has an × (Shift+Delete) that takes it off the list. The keyboard stays in the field.
 */
export function OptionInput({ kind, value = '', onChange, onBlur, ...props }: Props) {
  const id = useId();
  const options = useOptions(kind);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  /** Typing narrows the list; just opening it shows everything. */
  const [typed, setTyped] = useState(false);
  const [active, setActive] = useState(-1);

  const term = optionKey(value);
  const shown = typed && term ? options.filter((o) => optionKey(o.value).includes(term)) : options;
  const visible = open && shown.length > 0;
  const at = Math.min(active, shown.length - 1);

  // Fixed on the page (drawers and cards would cut it off), so it follows the field.
  useLayoutEffect(() => {
    if (!visible) return;
    const place = () => {
      const box = input.current?.getBoundingClientRect();
      const el = list.current;
      if (!box || !el) return;
      const below = window.innerHeight - box.bottom - 12;
      const above = box.top - 12;
      const up = below < Math.min(el.scrollHeight, 200) && above > below;
      el.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - Math.max(box.width, 220) - 8))}px`;
      el.style.minWidth = `${Math.max(box.width, 220)}px`;
      el.style.maxHeight = `${Math.max(80, Math.min(280, up ? above : below))}px`;
      el.style.top = up ? 'auto' : `${box.bottom + 4}px`;
      el.style.bottom = up ? `${window.innerHeight - box.top + 4}px` : 'auto';
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [visible, shown.length]);
  useEffect(() => {
    if (visible && at >= 0) list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [visible, at]);

  const show = () => {
    if (open) return;
    refreshOptions(3000);
    setTyped(false);
    setActive(-1);
    setOpen(true);
  };
  const pick = (o: FieldOption) => {
    onChange(o.value);
    setOpen(false);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (step) {
      e.preventDefault();
      if (!visible) return show();
      setActive(at < 0 && step < 0 ? shown.length - 1 : (at + step + shown.length) % shown.length);
    } else if (!visible) return;
    else if (e.key === 'Enter' && at >= 0) {
      e.preventDefault();
      pick(shown[at]);
    } else if (e.key === 'Escape') {
      // Only the list, not the drawer it is in.
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === 'Delete' && e.shiftKey && at >= 0) {
      e.preventDefault();
      if (canRemoveOption(shown[at])) removeOption(shown[at]);
    }
  };

  return (
    <>
      <input
        className="field"
        maxLength={80}
        autoComplete="off"
        {...props}
        ref={input}
        value={value}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={visible}
        aria-controls={visible ? id : undefined}
        aria-activedescendant={visible && at >= 0 ? `${id}-${at}` : undefined}
        onChange={(e) => {
          onChange(e.target.value);
          setTyped(true);
          setActive(-1);
          setOpen(true);
        }}
        onClick={show}
        onKeyDown={onKeyDown}
        onBlur={(e) => {
          setOpen(false);
          onBlur?.(e);
        }}
      />
      {visible &&
        createPortal(
          <ul ref={list} id={id} className="option-list" role="listbox" onMouseDown={(e) => e.preventDefault()}>
            {shown.map((o, i) => (
              <li
                key={optionKey(o.value)}
                id={`${id}-${i}`}
                role="option"
                aria-selected={optionKey(o.value) === term}
                className={i === at ? 'on' : undefined}
                onClick={() => pick(o)}
              >
                <span>{o.value}</span>
                {o.usedBy && <small title={inUse(o)}>in use</small>}
                {canRemoveOption(o) && (
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label={`Remove “${o.value}” from the list`}
                    title="Remove from the list"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeOption(o);
                    }}
                  >
                    <X size={13} />
                  </button>
                )}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </>
  );
}
