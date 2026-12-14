'use client';

import { createContext, useContext } from 'react';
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
  select: (path: string | null) => void;
  /** Write an element (or any raw value) into the slide draft. */
  update: (path: string, value: ContentNode) => void;
  get: <T extends ContentNode = DeckElement>(path: string) => T | undefined;
  goTo: (slideId: string) => void;
}

export const SlideContext = createContext<SlideCtx | null>(null);

export function useSlide(): SlideCtx {
  const ctx = useContext(SlideContext);
  if (!ctx) throw new Error('useSlide must be used inside a slide');
  return ctx;
}
