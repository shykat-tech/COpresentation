'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { THEME_PREFS, useTheme, type ThemePref } from '@/lib/theme';

export const THEME_ICON: Record<ThemePref, typeof Sun> = { system: Monitor, light: Sun, dark: Moon };

/** System / Light / Dark: a three-way switch for the app's look ("System" follows the computer). */
export function ThemeSwitch({ compact = false }: { compact?: boolean }) {
  const [, setTheme, pref] = useTheme();
  return (
    <div className={compact ? 'theme-switch is-compact' : 'theme-switch'} role="radiogroup" aria-label="Appearance">
      {THEME_PREFS.map(({ value, label }) => {
        const Icon = THEME_ICON[value];
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={pref === value}
            className={pref === value ? 'on' : undefined}
            onClick={() => setTheme(value)}
            title={value === 'system' ? 'Match the computer’s light / dark setting' : `${label} mode`}
          >
            <Icon size={14} />
            {!compact && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
}
