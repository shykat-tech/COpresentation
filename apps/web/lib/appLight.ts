import { useSyncExternalStore } from 'react';

/** The color washing over the app's background now: a client's brand color while their deck is pointed at, else none. */
let tint: string | null = null;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

/** Waits a moment, so passing over a row of cards doesn't make the light flicker. */
export function setLight(color: string | null) {
  clearTimeout(timer);
  timer = setTimeout(
    () => {
      if (tint === color) return;
      tint = color;
      listeners.forEach((l) => l());
    },
    color ? 90 : 260,
  );
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** The colors a page gives the light itself while it is open (Templates: the slide in front), else none. */
export interface RoomColors {
  colorA: string;
  colorB: string;
  background: string;
}
let room: RoomColors | null = null;
export function setRoom(colors: RoomColors | null) {
  room = colors;
  listeners.forEach((l) => l());
}
export const useRoom = () => useSyncExternalStore(subscribe, () => room, () => null);

export const useLight = () => useSyncExternalStore(subscribe, () => tint, () => null);
