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
export const useLight = () => useSyncExternalStore(subscribe, () => tint, () => null);
