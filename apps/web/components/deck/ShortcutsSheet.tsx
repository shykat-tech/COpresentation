'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl';
const ALT = isMac ? '⌥' : 'Alt';

/** Every shortcut the editor knows, by topic. Keep in step with the key handlers (SlideView, DeckEditor). */
const GROUPS: { title: string; keys: [string[], string][] }[] = [
  {
    title: 'Deck',
    keys: [
      [['←', '→'], 'Previous / next slide'],
      [[MOD, 'Shift', 'F'], 'Find and replace'],
      [['?'], 'This list'],
      [[MOD, '+'], 'Zoom in'],
      [[MOD, '−'], 'Zoom out'],
      [[MOD, '0'], 'Fit the slide'],
      [['Shift', 'R'], 'Rulers on / off'],
    ],
  },
  {
    title: 'Editing',
    keys: [
      [[MOD, 'Z'], 'Undo'],
      [[MOD, 'Shift', 'Z'], 'Redo'],
      [[MOD, 'C'], 'Copy'],
      [[MOD, 'X'], 'Cut'],
      [[MOD, 'V'], 'Paste (any slide or deck)'],
      [[MOD, 'D'], 'Duplicate'],
      [['Delete'], 'Remove / switch off'],
      [['Esc'], 'Deselect'],
      [['Double-click'], 'Type in a text, or add one on an empty spot'],
    ],
  },
  {
    title: 'Arrange',
    keys: [
      [['Shift', 'Click'], 'Select several'],
      [[MOD, 'G'], 'Group'],
      [[MOD, 'Shift', 'G'], 'Ungroup'],
      [['Arrows'], 'Nudge 1%'],
      [['Shift', 'Arrows'], 'Nudge 5%'],
      [[ALT, 'Drag'], 'Overlap on purpose (no snapping away)'],
      [['1 … 9', '0'], 'Opacity 10–90% / 100%'],
    ],
  },
  {
    title: 'Style and pictures',
    keys: [
      [[MOD, ALT, 'C'], 'Copy style'],
      [[MOD, ALT, 'V'], 'Paste style'],
      [['Shift', 'H'], 'Flip picture left–right'],
      [['Shift', 'V'], 'Flip picture up–down'],
      [['Enter'], 'Finish cropping'],
    ],
  },
  {
    title: 'Presenting',
    keys: [
      [['→', 'Space'], 'Next (reveals click animations first)'],
      [['←'], 'Back'],
      [['Esc'], 'Stop presenting'],
    ],
  },
];

export function ShortcutsSheet({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="shortcuts" role="dialog" aria-label="Keyboard shortcuts">
        <header>
          <strong>Keyboard shortcuts</strong>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>
        <div className="shortcuts-grid">
          {GROUPS.map((g) => (
            <section key={g.title}>
              <h3>{g.title}</h3>
              <dl>
                {g.keys.map(([keys, what]) => (
                  <div key={what}>
                    <dt>{what}</dt>
                    <dd>
                      {keys.map((k) => (
                        <kbd key={k}>{k}</kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
