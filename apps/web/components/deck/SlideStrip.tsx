'use client';

import { useEffect, useRef, useState, type DragEvent, type MouseEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  LayoutTemplate,
  MoreHorizontal,
  Plus,
  Square,
  Trash2,
  LayoutGrid,
  Bookmark,
  Paintbrush,
  X,
} from 'lucide-react';
import { settingHiding, similarName, similarSlides, slideType, slideTypeLabel, type Deck, type Slide } from '@pm-deck/shared';
import { cls } from './elements';
import { Thumb } from './Thumb';

const THUMB_W = 148;
const GRID_W = 232;
/** A copied slide (filmstrip menu), kept while moving between decks. */
let slideClip: Slide | null = null;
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
  /** Paste a copied slide after the slide at index `after` in deck.slides. */
  onPaste?: (after: number, slide: Slide) => void;
  /** Hover + between two slides: a blank slide, or the template picker, at index `at` in deck.slides. */
  onInsert?: (at: number, kind: 'blank' | 'template') => void;
  /** View only (Viewer role): open slides, nothing else. */
  readOnly?: boolean;
  /** Grid view: all slides as bigger tiles, wrapping (the filmstrip's grid button). */
  grid?: boolean;
  onToggleGrid?: () => void;
  /** Start / rename (name) or end (undefined) a section at this slide. */
  onSection?: (id: string, name: string | undefined) => void;
  /** Slides picked for bulk edit (Ctrl / Shift-click, the checkbox under a thumbnail). */
  picked?: string[];
  onPick?: (ids: string[]) => void;
  /** Move several slides so they start before index `to` (indexes in deck.slides). */
  onMoveMany?: (ids: string[], to: number) => void;
  /** Slides Ask AI is rewriting now. */
  working?: string[];
  /** Give the other slides of this slide's type (body: of its block) this slide's design. */
  onApplySimilar?: (id: string) => void;
}

/** Where a menu opens: down from the point, or up when it is low in the window. */
const menuAt = ({ x, y }: { x: number; y: number }) => ({
  left: Math.min(x, window.innerWidth - 280),
  ...(y < window.innerHeight * 0.55 ? { top: y } : { bottom: window.innerHeight - y }),
});

/** Filmstrip down the left of the canvas, real slide thumbnails: click to open, drag to reorder, ⋯ or right-click for actions. */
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
  onInsert,
  onPaste,
  readOnly = false,
  grid = false,
  onToggleGrid,
  onSection,
  onApplySimilar,
  picked = [],
  onPick,
  onMoveMany,
  working,
}: SlideStripProps) {
  /** Where a Shift-click range starts. */
  const anchor = useRef<string | null>(null);
  const toggle = (id: string) => {
    // The first pick takes the open slide along: that is what "this one too" means.
    const base = picked.length ? picked : id === currentId ? [] : [currentId];
    anchor.current = id;
    onPick?.(base.includes(id) ? base.filter((x) => x !== id) : [...base, id]);
  };
  const thumbClick = (id: string, e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => {
    if (onPick && (e.ctrlKey || e.metaKey)) return toggle(id);
    if (onPick && e.shiftKey) {
      const list = deck.slides.map((s) => s.id);
      const [a, b] = [list.indexOf(anchor.current ?? currentId), list.indexOf(id)].sort((x, y) => x - y);
      return onPick(list.slice(Math.max(0, a), b + 1));
    }
    anchor.current = id;
    if (picked.length) onPick?.([]);
    onSelect(id);
  };
  const thumbW = grid ? GRID_W : THUMB_W;
  /** The section whose name is being typed (slide id). */
  const [naming, setNaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  /** The + between two slides was clicked: where the new slide goes. */
  const [gap, setGap] = useState<{ at: number; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [drop, setDrop] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  /** Dragging a slide near the top or bottom edge scrolls the list. */
  const dragScroll = (e: DragEvent) => {
    const el = listRef.current;
    if (!el || drag === null) return;
    const r = el.getBoundingClientRect();
    if (e.clientY < r.top + 56) el.scrollBy(0, -12);
    else if (e.clientY > r.bottom - 56) el.scrollBy(0, 12);
  };

  // Keep the open slide in view.
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-strip="${CSS.escape(currentId)}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [currentId]);

  useEffect(() => {
    if (!menu && !gap) return;
    const close = () => {
      setMenu(null);
      setGap(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
    };
  }, [menu, gap]);

  const openMenu = (id: string, e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu({ id, x: e.type === 'contextmenu' ? e.clientX : r.left, y: e.type === 'contextmenu' ? e.clientY : r.bottom + 4 });
  };

  /** Insertion index (0…n) from the pointer's side of the hovered thumbnail. */
  const dropIndex = (e: DragEvent, i: number) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    // Down the filmstrip; along the row in the grid.
    return (grid ? e.clientX < r.left + r.width / 2 : e.clientY < r.top + r.height / 2) ? i : i + 1;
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

  /** Slides in each section (from its first slide to the next section). */
  const sectionSize = (i: number) => {
    let k = i + 1;
    while (k < n && !deck.slides[k].section) k++;
    return k - i;
  };

  return (
    <nav className={cls('strip', grid && 'is-grid')} aria-label="Slides">
      <div className="strip-list" ref={listRef} onDragOver={dragScroll}>
        {grid && !deck.slides[0]?.section && <div className="strip-section is-auto">Slides</div>}
        {deck.slides.map((s, i) => {
          const shownAt = visible.indexOf(s);
          const head =
            s.section !== undefined ? (
              <div className="strip-section" key={`sec-${s.id}`}>
                <Bookmark size={12} />
                {naming === s.id && !readOnly ? (
                  <input
                    autoFocus
                    onFocus={(e) => e.target.select()}
                    defaultValue={s.section}
                    onBlur={(e) => {
                      onSection?.(s.id, e.target.value.trim() || 'Section');
                      setNaming(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      if (e.key === 'Escape') setNaming(null);
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="strip-section-name"
                    onClick={() => !readOnly && setNaming(s.id)}
                    title={readOnly ? s.section : 'Rename the section'}
                  >
                    {s.section || 'Section'}
                  </button>
                )}
                <small>{sectionSize(i)}</small>
                {!readOnly && onSection && (
                  <button
                    type="button"
                    className="strip-section-x"
                    onClick={() => onSection(s.id, undefined)}
                    title="Remove the section (keeps its slides)"
                    aria-label="Remove the section"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            ) : null;
          return [
            head,
            <div
              key={s.id}
              data-strip={s.id}
              className={cls(
                'strip-item',
                s.id === currentId && 'on',
                shownAt < 0 && 'off',
                picked.includes(s.id) && 'is-picked',
                working?.includes(s.id) && 'is-working',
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
                const moved = deck.slides[from]?.id;
                if (moved && picked.length > 1 && picked.includes(moved) && onMoveMany) onMoveMany(picked, at);
                else if (to !== from) onMove(from, to);
                setDrag(null);
                setDrop(null);
              }}
              onContextMenu={(e) => !readOnly && openMenu(s.id, e)}
            >
              {!readOnly && onInsert && drag === null && (
                <button
                  type="button"
                  className={cls('strip-insert', gap?.at === i && 'on')}
                  draggable={false}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    const r = e.currentTarget.getBoundingClientRect();
                    setMenu(null);
                    setGap({ at: i, x: grid ? r.right : r.left + r.width / 2 + 16, y: r.top + r.height / 2 });
                  }}
                  aria-label={
                    i === 0
                      ? 'Add a slide at the start'
                      : `Add a slide between ${deck.slides[i - 1].label} and ${s.label}`
                  }
                  title="Add a slide here"
                >
                  <Plus size={13} />
                </button>
              )}
              {/* A div, not a button: slides contain buttons of their own. */}
              <div
                role="button"
                tabIndex={0}
                className="strip-thumb"
                onClick={(e) => thumbClick(s.id, e)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(s.id))}
                aria-current={s.id === currentId ? 'true' : undefined}
                aria-label={`${s.label}${shownAt < 0 ? ` (${hiddenNote(s)})` : ''}${picked.includes(s.id) ? ', picked' : ''}`}
                title={shownAt < 0 ? `${s.label} · ${hiddenNote(s)}` : s.label}
              >
                <Thumb deck={deck} slide={s} visible={visible} number={shownAt + 1 || i + 1} width={thumbW} />
                <span className={`strip-type is-${slideType(s)}`} aria-hidden>
                  {slideTypeLabel(slideType(s))}
                </span>
                {shownAt < 0 && (
                  <span className="strip-hidden" aria-hidden>
                    <EyeOff size={12} />
                  </span>
                )}
              </div>
              <div className="strip-meta">
                {/* The number turns into a checkbox on hover, and stays one while picking: nothing covers the slide. */}
                <span className={cls('strip-lead', onPick && 'can-pick', picked.length > 0 && 'is-picking')}>
                  <span className="strip-num">{shownAt >= 0 ? shownAt + 1 : '–'}</span>
                  {onPick && (
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={picked.includes(s.id)}
                      className={cls('strip-check', picked.includes(s.id) && 'on')}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (e.shiftKey) thumbClick(s.id, e);
                        else if (picked.length) toggle(s.id);
                        else {
                          anchor.current = s.id;
                          onPick([s.id]);
                        }
                      }}
                      aria-label={`Pick ${s.label} for bulk edit`}
                      title="Pick several slides to change them together (Ctrl / Shift-click works too)"
                    >
                      <Check size={11} strokeWidth={3} />
                    </button>
                  )}
                </span>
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
            </div>,
          ];
        })}
        {!readOnly && (
          <button type="button" className="strip-add" onClick={onAdd} title="Add a slide after the current one">
            <Plus size={18} />
            <span>Add slide</span>
          </button>
        )}
      </div>
      {onToggleGrid && (
        <button
          type="button"
          className={cls('strip-grid-btn', grid && 'on')}
          onClick={onToggleGrid}
          title={grid ? 'Back to the filmstrip' : 'See all slides in a grid'}
          aria-pressed={grid}
        >
          {grid ? <X size={16} /> : <LayoutGrid size={16} />}
          <span>{grid ? 'Close grid' : 'Grid'}</span>
        </button>
      )}

      {gap && onInsert && (
        <div
          className="menu strip-menu"
          role="menu"
          style={menuAt(gap)}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button type="button" role="menuitem" onClick={() => (onInsert(gap.at, 'blank'), setGap(null))}>
            <Square size={14} /> Blank slide
          </button>
          <button type="button" role="menuitem" onClick={() => (onInsert(gap.at, 'template'), setGap(null))}>
            <LayoutTemplate size={14} /> From a template…
          </button>
        </div>
      )}

      {menu && menuSlide && (
        <div
          className="menu strip-menu"
          role="menu"
          style={menuAt(menu)}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button type="button" role="menuitem" onClick={() => (onDuplicate(menu.id), setMenu(null))}>
            <Copy size={14} /> Duplicate
          </button>
          {onPaste && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  slideClip = structuredClone(menuSlide);
                  setMenu(null);
                }}
              >
                <ClipboardCopy size={14} /> Copy slide
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!slideClip}
                onClick={() => {
                  if (slideClip) onPaste(menuIndex, structuredClone(slideClip));
                  setMenu(null);
                }}
                title={
                  slideClip
                    ? `Paste “${slideClip.label}” after this slide`
                    : 'Copy a slide first (this or another deck)'
                }
              >
                <ClipboardPaste size={14} /> Paste slide after
              </button>
            </>
          )}
          {onApplySimilar && similarSlides(deck, menuSlide).length > 0 && (
            <button
              type="button"
              role="menuitem"
              onClick={() => (onApplySimilar(menu.id), setMenu(null))}
              title="Background, layout, positions, text styles and cards. Their words and pictures stay."
            >
              <Paintbrush size={14} /> Same design for the other {similarName(menuSlide, 2)}
            </button>
          )}
          {onSection && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                if (menuSlide.section === undefined) {
                  onSection(menu.id, 'New section');
                  setNaming(menu.id);
                } else setNaming(menu.id);
                setMenu(null);
              }}
            >
              <Bookmark size={14} /> {menuSlide.section === undefined ? 'Start a section here' : 'Rename section'}
            </button>
          )}
          <button type="button" role="menuitem" onClick={() => (onSetShown(menu.id, !menuShown), setMenu(null))}>
            {menuShown ? <EyeOff size={14} /> : <Eye size={14} />} {menuShown ? 'Hide from deck' : 'Show in deck'}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={menuIndex <= 0}
            onClick={() => (onMove(menuIndex, menuIndex - 1), setMenu(null))}
          >
            <ArrowUp size={14} /> Move earlier
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={menuIndex >= n - 1}
            onClick={() => (onMove(menuIndex, menuIndex + 1), setMenu(null))}
          >
            <ArrowDown size={14} /> Move later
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
