'use client';

import { useEffect, useRef, useState, type DragEvent, type MouseEvent } from 'react';
import { ArrowLeft, ArrowRight, Copy, Eye, EyeOff, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { settingHiding, type Deck, type Slide } from '@pm-deck/shared';
import { cls } from './elements';
import { Thumb } from './Thumb';

const THUMB_W = 148;
const MIME = 'application/x-deck-slide';

export interface SlideStripProps {
  deck: Deck;
  visible: Slide[];
  currentId: string;
  onSelect: (id: string) => void;
  /** Move the slide at `from` so it ends up at index `to` (indexes in deck.slides). */
  onMove: (from: number, to: number) => void;
  onDuplicate: (id: string) => void;
  /** Show (true) or hide (false) a slide in the deck. */
  onSetShown: (id: string, shown: boolean) => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
  /** View only (Viewer role): open slides, nothing else. */
  readOnly?: boolean;
}

/** Filmstrip of real slide thumbnails: click to open, drag to reorder, ⋯ or right-click for actions. */
export function SlideStrip({
  deck,
  visible,
  currentId,
  onSelect,
  onMove,
  onDuplicate,
  onSetShown,
  onDelete,
  onAdd,
  readOnly = false,
}: SlideStripProps) {
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [drop, setDrop] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Keep the open slide in view.
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-strip="${CSS.escape(currentId)}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [currentId]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
    };
  }, [menu]);

  const openMenu = (id: string, e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu({ id, x: e.type === 'contextmenu' ? e.clientX : r.left, y: e.type === 'contextmenu' ? e.clientY : r.top });
  };

  /** Insertion index (0…n) from the pointer's side of the hovered thumbnail. */
  const dropIndex = (e: DragEvent, i: number) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return e.clientX < r.left + r.width / 2 ? i : i + 1;
  };

  const n = deck.slides.length;
  const menuSlide = menu && deck.slides.find((s) => s.id === menu.id);
  const menuIndex = menuSlide ? deck.slides.indexOf(menuSlide) : -1;
  const menuShown = !!menuSlide && visible.includes(menuSlide);
  /** Why a slide is out of the deck: hidden by hand, or by a deck setting (e.g. Intro off). */
  const hiddenNote = (s: Slide) => {
    const gate = settingHiding(deck, s);
    return gate ? `Hidden: ${gate.reason}` : 'Hidden';
  };

  return (
    <nav className="strip" aria-label="Slides">
      <div className="strip-list" ref={listRef}>
        {deck.slides.map((s, i) => {
          const shownAt = visible.indexOf(s);
          return (
            <div
              key={s.id}
              data-strip={s.id}
              className={cls(
                'strip-item',
                s.id === currentId && 'on',
                shownAt < 0 && 'off',
                drag === i && 'is-dragging',
                drop === i && drag !== null && 'drop-before',
                drop === i + 1 && i === n - 1 && drag !== null && 'drop-after',
              )}
              draggable={!readOnly}
              onDragStart={(e) => {
                e.dataTransfer.setData(MIME, String(i));
                e.dataTransfer.effectAllowed = 'move';
                setDrag(i);
              }}
              onDragEnd={() => {
                setDrag(null);
                setDrop(null);
              }}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(MIME)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                setDrop(dropIndex(e, i));
              }}
              onDrop={(e) => {
                const raw = e.dataTransfer.getData(MIME);
                if (raw === '') return;
                e.preventDefault();
                const from = Number(raw);
                const at = dropIndex(e, i);
                // Removing the dragged slide first shifts later positions left by one.
                const to = at > from ? at - 1 : at;
                if (to !== from) onMove(from, to);
                setDrag(null);
                setDrop(null);
              }}
              onContextMenu={(e) => !readOnly && openMenu(s.id, e)}
            >
              {/* A div, not a button: slides contain buttons of their own. */}
              <div
                role="button"
                tabIndex={0}
                className="strip-thumb"
                onClick={() => onSelect(s.id)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(s.id))}
                aria-current={s.id === currentId ? 'true' : undefined}
                aria-label={shownAt < 0 ? `${s.label} (${hiddenNote(s)})` : s.label}
                title={shownAt < 0 ? `${s.label} · ${hiddenNote(s)}` : s.label}
              >
                <Thumb deck={deck} slide={s} visible={visible} number={shownAt + 1 || i + 1} width={THUMB_W} />
                {shownAt < 0 && (
                  <span className="strip-hidden">
                    <EyeOff size={13} /> Hidden
                  </span>
                )}
              </div>
              <div className="strip-meta">
                <span className="strip-num">{shownAt >= 0 ? shownAt + 1 : '–'}</span>
                <span className="strip-label">{s.label}</span>
                {!readOnly && (
                  <>
                    <button
                      type="button"
                      className={cls('strip-eye', shownAt < 0 && 'is-off')}
                      onClick={() => onSetShown(s.id, shownAt < 0)}
                      onPointerDown={(e) => e.stopPropagation()}
                      aria-pressed={shownAt < 0}
                      aria-label={shownAt < 0 ? `Show ${s.label} in the deck` : `Hide ${s.label} from the deck`}
                      title={shownAt < 0 ? `Show in deck (${hiddenNote(s)})` : 'Hide from deck'}
                    >
                      {shownAt < 0 ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                    <button
                      type="button"
                      className="strip-more"
                      onClick={(e) => openMenu(s.id, e)}
                      onPointerDown={(e) => e.stopPropagation()}
                      aria-label={`Actions for ${s.label}`}
                    >
                      <MoreHorizontal size={14} />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
        {!readOnly && (
          <button type="button" className="strip-add" onClick={onAdd} title="Add a slide after the current one">
            <Plus size={18} />
            <span>Add slide</span>
          </button>
        )}
      </div>

      {menu && menuSlide && (
        <div
          className="menu"
          role="menu"
          style={{ left: menu.x, top: menu.y }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button type="button" role="menuitem" onClick={() => (onDuplicate(menu.id), setMenu(null))}>
            <Copy size={14} /> Duplicate
          </button>
          <button type="button" role="menuitem" onClick={() => (onSetShown(menu.id, !menuShown), setMenu(null))}>
            {menuShown ? <EyeOff size={14} /> : <Eye size={14} />} {menuShown ? 'Hide from deck' : 'Show in deck'}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={menuIndex <= 0}
            onClick={() => (onMove(menuIndex, menuIndex - 1), setMenu(null))}
          >
            <ArrowLeft size={14} /> Move earlier
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={menuIndex >= n - 1}
            onClick={() => (onMove(menuIndex, menuIndex + 1), setMenu(null))}
          >
            <ArrowRight size={14} /> Move later
          </button>
          <hr />
          <button
            type="button"
            role="menuitem"
            className="danger"
            disabled={n < 2}
            onClick={() => (onDelete(menu.id), setMenu(null))}
          >
            <Trash2 size={14} /> Delete
          </button>
        </div>
      )}
    </nav>
  );
}
