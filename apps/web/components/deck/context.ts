'use client';

import { createContext, useContext, type PointerEvent } from 'react';
import type { Content, ContentNode, Deck, DeckElement, Slide, StyleLayer } from '@pm-deck/shared';

export interface SlideCtx {
  deck: Deck;
  slide: Slide;
  /** Content including unsaved draft edits. */
  content: Content;
  layer: StyleLayer;
  editable: boolean;
  /** Slides currently shown in the deck (for the contents block). */
  visible: Slide[];
  selectedPath: string | null;
  /** Other elements selected with Shift (multi-select). */
  multi: string[];
  /** Select an element; `additive` (Shift-click) adds it to / removes it from the selection. */
  select: (path: string | null, additive?: boolean) => void;
  /** Presenting with animations: elements animate in (thumbnails and the editor show them still). */
  animate: boolean;
  /** Click steps already revealed on this slide (elements with a later `anim.step` wait). */
  step: number;
  /** Write an element (or any raw value) into the slide draft. */
  update: (path: string, value: ContentNode, transient?: boolean) => void;
  /** Text element currently being typed in (double-click); single click only selects it. */
  editingPath: string | null;
  setEditing: (path: string | null, point?: { x: number; y: number }) => void;
  /** Pointer down on an element in edit mode: select it and start a move once the pointer travels. */
  grab: (e: PointerEvent<HTMLElement>, path: string) => void;
  get: <T extends ContentNode = DeckElement>(path: string) => T | undefined;
  /** Values for `{tokens}` in texts (template decorations): client, n (slide number). */
  vars: Record<string, string | number | undefined>;
  /** Ask AI at work on these elements (glow), or just finished with them (afterglow). */
  ai: { paths: string[]; done: boolean } | null;
  goTo: (slideId: string) => void;
  /** A thumbnail or print page: no live players (videos, embeds) and no motion. */
  still?: boolean;
}

export const SlideContext = createContext<SlideCtx | null>(null);

export function useSlide(): SlideCtx {
  const ctx = useContext(SlideContext);
  if (!ctx) throw new Error('useSlide must be used inside a slide');
  return ctx;
}
