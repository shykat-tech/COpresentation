'use client';

import { useEffect, useMemo } from 'react';
import type { Deck, Slide } from '@pm-deck/shared';
import { lightOf, roomColors } from '@/components/deck/theme';
import { setRoom, type RoomColors } from './appLight';
import { useTheme } from './theme';

function useRoom(room: RoomColors | null) {
  useEffect(() => setRoom(room), [room]);
  useEffect(() => () => setRoom(null), []);
}

/** The light behind the page flows in this slide's colors while the page is open (Templates, Decks). */
export function useRoomLight(deck: Deck | null | undefined, slide: Slide | undefined) {
  const [theme] = useTheme();
  useRoom(useMemo(() => (deck && slide ? roomColors(deck, slide, theme) : null), [deck, slide, theme]));
}

/** The same with one color: a project's, a client's brand (Works, Client brands). Null = the app's own light. */
export function useColorLight(color: string | null | undefined) {
  const [theme] = useTheme();
  useRoom(useMemo(() => (color ? lightOf(color, theme) : null), [color, theme]));
}
