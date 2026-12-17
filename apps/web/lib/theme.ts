'use client';

import { useEffect, useState } from 'react';

/** The app's light / dark look, on <html data-theme>. Kept per browser; until chosen it follows the system. */
export type Theme = 'light' | 'dark';
export const THEME_KEY = 'co-theme';

/**
 * Runs in <head> before the first paint (app/layout.tsx), so a light page never flashes dark.
 * Plain ES5 on purpose: it is inlined as a string.
 */
export const THEME_BOOT = `(function(){try{var t=localStorage.getItem('${THEME_KEY}');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme='dark';}})();`;

const current = (): Theme =>
  typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';

/** The theme and a setter; every user of the hook follows a change made anywhere (other tabs too). */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>('dark');
  useEffect(() => {
    setThemeState(current());
    const sync = () => setThemeState(current());
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_KEY || (e.newValue !== 'light' && e.newValue !== 'dark')) return;
      document.documentElement.dataset.theme = e.newValue;
      sync();
    };
    window.addEventListener('co-theme', sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('co-theme', sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const set = (t: Theme) => {
    document.documentElement.dataset.theme = t;
    try {
      localStorage.setItem(THEME_KEY, t);
    } catch {
      /* private mode: this page only */
    }
    window.dispatchEvent(new Event('co-theme'));
  };
  return [theme, set];
}
