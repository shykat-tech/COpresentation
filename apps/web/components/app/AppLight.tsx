'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { BackdropProps } from '@/components/deck/ImmersiveBackdrop';
import { SceneLayer } from '@/components/deck/PresentStage';
import { setLight, useLight, useRoom } from '@/lib/appLight';
import { useTheme } from '@/lib/theme';

/** Wind over hills: white light on black, silver on white. The app has no color of its own. */
const DARK: BackdropProps = { preset: 'drift', noise: 0.5, speed: 0.4, intensity: 1, grain: 0.05, mouse: 0.7, colorA: '#111214', colorB: '#6c6e74', background: '#070708', x: 0, y: 0, zoom: 1 };
const LIGHT: BackdropProps = { ...DARK, colorA: '#dcdde1', colorB: '#c3c5cc', background: '#ffffff' };

/**
 * The living light behind every app page (not the editor, which has the slide's own: StageAmbient). One scene that keeps
 * running from page to page: bright on Home, a low glow elsewhere. Pointing at a deck washes it in that client's color;
 * on Templates it flows in the colors of the slide in front (`setRoom`).
 */
export function AppLight({ home }: { /** The bright setting, whatever the page (the sign-in screen). */ home?: boolean }) {
  const path = usePathname() ?? '/';
  const [theme] = useTheme();
  const tint = useLight();
  const room = useRoom();
  /** The last color stays while it fades out. */
  const [shown, setShown] = useState('#000');
  useEffect(() => {
    if (tint) setShown(tint);
  }, [tint]);
  useEffect(() => setLight(null), [path]);
  const editor = path.startsWith('/p/') || (/^\/decks\/[^/]+$/.test(path) && path !== '/decks/new');
  if (editor && !home) return null;
  return (
    <div className="app-light" data-place={home || path === '/' ? 'home' : room ? 'room' : 'page'} aria-hidden>
      <div className="app-light-scene">
        <SceneLayer key={theme} target={{ ...(theme === 'light' ? LIGHT : DARK), ...(home ? null : room) }} duration={0.7} />
      </div>
      <div className="app-light-tint" style={{ background: shown, opacity: tint ? 0.6 : 0 }} />
      <div className="app-light-veil" />
    </div>
  );
}
