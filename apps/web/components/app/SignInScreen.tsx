'use client';

import type { ReactNode } from 'react';
import { AppLight } from './AppLight';
import { PointsCanvas } from './PointsCanvas';
import { ProductMark } from './ProductMark';
import { ThemeSwitch } from './ThemeToggle';

/** The screen before the app: the interactive points at the right, a large word and what to do at the left (CSS 61-sign-in.css). */
export function SignInScreen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="signin">
      <AppLight home />
      {/* The points have the whole screen; what to do stands on it, without a box. */}
      <div className="signin-art">
        <PointsCanvas className="signin-canvas" />
      </div>
      <header className="signin-top">
        <ProductMark />
        <ThemeSwitch compact />
      </header>
      <main className="signin-side">
        <h1 className={title.length > 9 ? 'is-long' : undefined}>{title}</h1>
        <div className="signin-body">{children}</div>
      </main>
    </div>
  );
}
