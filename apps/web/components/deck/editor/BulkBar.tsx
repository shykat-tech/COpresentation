'use client';

import { useState } from 'react';
import { AArrowDown, AArrowUp, Copy, Eye, EyeOff, Sparkles, Trash2, X } from 'lucide-react';
import {
  styleTexts,
  slideType,
  slideTypeLabel,
  type AccentMode,
  type Deck,
  type Slide,
  type SlideStyle,
  type SlideType,
  type SurfaceMode,
  type TextStyle,
  type TransitionKind,
} from '@pm-deck/shared';
import { TRANSITIONS } from '../transitions';

type Roles = 'title' | 'text' | 'all';
const ROLES: Record<Roles, string[] | null> = { title: ['title'], text: ['subtitle', 'body', 'label', 'quote', 'eyebrow'], all: null };

/**
 * Bulk edit: the bar over the filmstrip (and at the foot of the grid) while several slides are picked. Every control
 * changes all of them at once; one Undo takes it back (DeckBar).
 */
export function BulkBar({
  deck,
  picked,
  onPick,
  onPatch,
  onSlides,
  onSetShown,
  onDuplicate,
  onDelete,
  onAsk,
}: {
  deck: Deck;
  picked: string[];
  onPick: (ids: string[]) => void;
  onPatch: (patch: Partial<Slide>, label: string) => void;
  /** Change each picked slide with `fn`. */
  onSlides: (fn: (s: Slide) => Slide, label: string) => void;
  onSetShown: (shown: boolean) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onAsk: () => void;
}) {
  const [role, setRole] = useState<Roles>('title');
  const slides = deck.slides.filter((s) => picked.includes(s.id));
  const n = slides.length;
  if (n < 2) return null;
  /** The value they all share, or '' (= mixed). */
  const shared = <T,>(get: (s: Slide) => T): T | '' => (slides.every((s) => get(s) === get(slides[0])) ? get(slides[0]) : '');
  const types = [...new Set(deck.slides.map((s) => slideType(s)))] as SlideType[];
  const surface = shared((s) => s.surface);
  const color = shared((s) => (s.surface === 'custom' ? s.surfaceColor : undefined));
  const hidden = slides.every((s) => s.hidden);
  const text = (style: TextStyle, label: string) => onSlides((s) => styleTexts(s, ROLES[role], style), label);

  return (
    <div className="bulk-bar" role="toolbar" aria-label={`Change ${n} slides`}>
      <strong>{n} slides</strong>
      <select
        className="field select"
        value=""
        aria-label="Pick slides"
        title="Pick slides"
        onChange={(e) => {
          const v = e.target.value;
          onPick(deck.slides.filter((s) => v === 'all' || slideType(s) === v).map((s) => s.id));
        }}
      >
        <option value="" disabled>
          Pick…
        </option>
        <option value="all">All {deck.slides.length} slides</option>
        {types.map((t) => (
          <option key={t} value={t}>
            All of type {slideTypeLabel(t)}
          </option>
        ))}
      </select>
      <span className="bulk-sep" />
      <select
        className="field select"
        value={surface}
        aria-label="Page color"
        title="Page color. Text and cards switch color to keep contrast."
        onChange={(e) => {
          const v = e.target.value as SurfaceMode;
          onPatch({ surface: v, surfaceColor: v === 'custom' ? (slides.find((s) => s.surfaceColor)?.surfaceColor ?? '#be1e2d') : undefined }, 'page color');
        }}
      >
        <option value="" disabled>
          Page…
        </option>
        <option value="deck">Deck page</option>
        <option value="dark">Dark page</option>
        <option value="light">Light page</option>
        <option value="brand">Brand color</option>
        <option value="custom">Own color</option>
      </select>
      {surface === 'custom' && (
        <input
          type="color"
          className="bulk-color"
          value={color || '#be1e2d'}
          aria-label="Page color"
          onChange={(e) => onPatch({ surface: 'custom', surfaceColor: e.target.value }, 'page color')}
        />
      )}
      <select
        className="field select"
        value={shared((s) => s.accent)}
        aria-label="Accent"
        title="Highlights, glows and line art"
        onChange={(e) => onPatch({ accent: e.target.value as AccentMode }, 'accent')}
      >
        <option value="" disabled>
          Accent…
        </option>
        <option value="neutral">Neutral accent</option>
        <option value="brand">Brand accent</option>
      </select>
      <select
        className="field select"
        value={shared((s) => s.style)}
        aria-label="Style"
        title="Style layer"
        onChange={(e) => onPatch({ style: e.target.value as SlideStyle }, 'style')}
      >
        <option value="" disabled>
          Style…
        </option>
        <option value="auto">Auto style</option>
        <option value="regular">Regular</option>
        <option value="premium">Premium</option>
        <option value="immersive">Immersive</option>
      </select>
      <select
        className="field select"
        value={shared((s) => s.transition ?? 'deck')}
        aria-label="Transition"
        title="How the slides come in when presenting"
        onChange={(e) => onPatch({ transition: e.target.value === 'deck' ? undefined : (e.target.value as TransitionKind) }, 'transition')}
      >
        <option value="" disabled>
          Transition…
        </option>
        <option value="deck">Deck transition</option>
        {TRANSITIONS.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </select>
      <span className="bulk-sep" />
      <select className="field select" value={role} aria-label="Which texts" title="Which texts the size, weight and color change" onChange={(e) => setRole(e.target.value as Roles)}>
        <option value="title">Titles</option>
        <option value="text">Texts</option>
        <option value="all">All texts</option>
      </select>
      <button type="button" className="icon-btn" title="Smaller" aria-label="Smaller texts" onClick={() => text({ scale: 1 / 1.08 }, 'text size')}>
        <AArrowDown size={16} />
      </button>
      <button type="button" className="icon-btn" title="Larger" aria-label="Larger texts" onClick={() => text({ scale: 1.08 }, 'text size')}>
        <AArrowUp size={16} />
      </button>
      <select className="field select" value="" aria-label="Text weight" title="Text weight" onChange={(e) => text({ weight: Number(e.target.value) }, 'text weight')}>
        <option value="" disabled>
          Weight…
        </option>
        {[300, 400, 500, 600, 700].map((w) => (
          <option key={w} value={w}>
            {{ 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold' }[w]}
          </option>
        ))}
      </select>
      <span className="bulk-sep" />
      <button type="button" className="icon-btn" title={hidden ? 'Show in the deck' : 'Hide from the deck'} aria-label={hidden ? 'Show slides' : 'Hide slides'} onClick={() => onSetShown(hidden)}>
        {hidden ? <Eye size={15} /> : <EyeOff size={15} />}
      </button>
      <button type="button" className="icon-btn" title="Duplicate" aria-label="Duplicate slides" onClick={onDuplicate}>
        <Copy size={15} />
      </button>
      <button type="button" className="icon-btn" title="Delete" aria-label="Delete slides" onClick={onDelete}>
        <Trash2 size={15} />
      </button>
      <button type="button" className="similar-btn" onClick={onAsk} title="Ask AI to change these slides">
        <Sparkles size={14} /> Ask AI
      </button>
      <button type="button" className="icon-btn" title="Done (Esc)" aria-label="Stop picking slides" onClick={() => onPick([])}>
        <X size={15} />
      </button>
    </div>
  );
}
