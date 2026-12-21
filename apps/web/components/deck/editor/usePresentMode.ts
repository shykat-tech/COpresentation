'use client';

import { useCallback, useEffect, useState } from 'react';
import { openPresenterWindow } from '../PresenterView';

/**
 * Edit / present mode: full screen while presenting (leaving full screen or Esc goes back to editing), and the
 * presenter view's window while presenting with it.
 */
export function usePresentMode(onBlocked: (message: string) => void) {
  const [mode, setMode] = useState<'edit' | 'present'>('edit');
  const [presenterWin, setPresenterWin] = useState<Window | null>(null);

  const start = async (withPresenter = false) => {
    if (withPresenter) {
      const w = openPresenterWindow();
      if (w) setPresenterWin(w);
      else onBlocked('The browser blocked the presenter window. Allow pop-ups for this site and try again.');
    }
    setMode('present');
    try {
      await document.documentElement.requestFullscreen?.();
    } catch {
      /* fullscreen not allowed: still present in the window */
    }
  };
  const exit = useCallback(() => {
    setMode('edit');
    setPresenterWin((w) => {
      if (w && !w.closed) w.close();
      return null;
    });
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, []);
  useEffect(() => {
    const onFs = () => !document.fullscreenElement && setMode('edit');
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);
  useEffect(() => {
    if (mode !== 'present') return;
    const onEsc = (e: KeyboardEvent) => e.key === 'Escape' && exit();
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [mode, exit]);
  /** Opens the presenter view while already presenting. */
  const openPresenter = () => {
    const w = openPresenterWindow();
    if (w) setPresenterWin(w);
  };
  const closePresenter = useCallback(() => setPresenterWin(null), []);

  return { mode, presenterWin, start, exit, openPresenter, closePresenter };
}
