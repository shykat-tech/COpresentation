'use client';

import { useEffect, useLayoutEffect, useState } from 'react';

/**
 * The app's light / dark look, on <html data-theme>. The choice (light, dark or system) is kept per browser;
 * "system" (the default) follows the computer's setting, live: switching the OS to dark turns the app dark too.
 */
export type Theme = 'light' | 'dark';
export type ThemePref = Theme | 'system';
export const THEME_KEY = 'co-theme';
export const THEME_PREFS: { value: ThemePref; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/**
 * Runs in <head> before the first paint (app/layout.tsx), so a light page never flashes dark, and keeps
 * "system" in step with the OS on every page. Plain ES5 on purpose: it is inlined as a string.
 */
export const THEME_BOOT = `(function(){var d=document.documentElement,m;function pref(){try{return localStorage.getItem('${THEME_KEY}');}catch(e){return null;}}function apply(){var t=pref();if(t!=='light'&&t!=='dark')t=m&&m.matches?'light':'dark';d.dataset.theme=t;}try{m=matchMedia('(prefers-color-scheme: light)');}catch(e){}apply();try{var on=function(){var t=pref();if(t==='light'||t==='dark')return;apply();window.dispatchEvent(new Event('co-theme'));};if(m.addEventListener)m.addEventListener('change',on);else m.addListener(on);}catch(e){}})();`;

const current = (): Theme =>
  typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';

const storedPref = (): ThemePref => {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === 'light' || t === 'dark' ? t : 'system';
  } catch {
    return 'system';
  }
};

const systemTheme = (): Theme => (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

/**
 * Puts the theme back on <html> when React had to draw the whole page anew while loading (now and then it does, and drops
 * what THEME_BOOT had set: a light page turned dark). Once, in app/layout.tsx; runs before the browser paints.
 */
export function ThemeKeeper() {
  useLayoutEffect(() => {
    if (document.documentElement.dataset.theme) return;
    const pref = storedPref();
    document.documentElement.dataset.theme = pref === 'system' ? systemTheme() : pref;
    window.dispatchEvent(new Event('co-theme'));
  }, []);
  return null;
}

/**
 * The theme on screen, a setter for the choice, and the choice itself. Every user of the hook follows a change
 * made anywhere: here, in other tabs, or in the OS while on "system".
 */
export function useTheme(): [Theme, (t: ThemePref) => void, ThemePref] {
  const [theme, setThemeState] = useState<Theme>('dark');
  const [pref, setPrefState] = useState<ThemePref>('system');
  useEffect(() => {
    const sync = () => {
      setThemeState(current());
      setPrefState(storedPref());
    };
    sync();
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_KEY) return;
      document.documentElement.dataset.theme =
        e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : systemTheme();
      sync();
    };
    window.addEventListener('co-theme', sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('co-theme', sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const set = (t: ThemePref) => {
    document.documentElement.dataset.theme = t === 'system' ? systemTheme() : t;
    try {
      if (t === 'system') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, t);
    } catch {
      /* private mode: this page only */
    }
    window.dispatchEvent(new Event('co-theme'));
  };
  return [theme, set, pref];
}
