'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Deck, Slide } from '@pm-deck/shared';
import { backdropProps, slideTheme } from './theme';
import { stillBackground } from './scenes';

/** The current slide's background as a CSS picture: its scene's still, or its page color with a soft glow. */
function ambientOf(deck: Deck, slide: Slide): { bg: string; tone: 'dark' | 'light' } {
  const theme = slideTheme(deck, slide);
  const bp = backdropProps(deck, slide, theme);
  if (bp) return { bg: stillBackground(bp.preset, bp), tone: theme.tone };
  const { background: bg, colorA, colorB } = theme.scene;
  return {
    bg: `radial-gradient(70% 80% at 25% 30%, ${colorA}55, transparent 70%), radial-gradient(60% 70% at 80% 75%, ${colorB}33, transparent 70%), ${bg}`,
    tone: theme.tone,
  };
}

/**
 * The editor's whole backdrop: a heavily blurred copy of the current slide's background behind every panel (which are
 * frosted glass over it), so the slide sits in its own light. Washed pale in the light theme, shaded deep in the dark
 * one, so the slide always stands apart. A change of slide or scene cross-fades. Pictures only, no WebGL.
 */
export function StageAmbient({ deck, slide }: { deck: Deck; slide: Slide }) {
  const { bg, tone } = useMemo(() => ambientOf(deck, slide), [deck, slide]);
  const [layers, setLayers] = useState<{ id: number; bg: string }[]>(() => [{ id: 0, bg }]);
  const next = useRef(1);
  useEffect(() => {
    setLayers((ls) => (ls[ls.length - 1]?.bg === bg ? ls : [...ls.slice(-1), { id: next.current++, bg }]));
  }, [bg]);
  return (
    // data-tone: the slide's own lightness; a light slide in the dark editor (or the reverse) gets a stronger veil,
    // so the chrome's labels keep their contrast.
    <div className="stage-ambient" data-tone={tone} aria-hidden>
      {layers.map((l, i) => (
        <div
          key={l.id}
          className={i === layers.length - 1 && layers.length > 1 ? 'is-in' : undefined}
          style={{ background: l.bg }}
          onAnimationEnd={() => setLayers((ls) => ls.slice(-1))}
        />
      ))}
    </div>
  );
}
