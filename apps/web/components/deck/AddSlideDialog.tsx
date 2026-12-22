'use client';

import { useEffect, useMemo } from 'react';
import { X } from 'lucide-react';
import type { Deck, Slide } from '@pm-deck/shared';
import { SLIDE_TEMPLATES, slideFromTemplate, type SlideTemplate } from './slideTemplates';
import { Thumb } from './Thumb';

const GROUPS: SlideTemplate['group'][] = ['Opening', 'COdesign', 'Client pitch', 'Closing'];

/** Picker for a new slide: every kind of slide, previewed in this deck's look. */
export function AddSlideDialog({
  deck,
  visible,
  onPick,
  onClose,
}: {
  deck: Deck;
  visible: Slide[];
  onPick: (slide: Slide) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Previews use this deck's theme and client, with the template's placeholder text.
  const previews = useMemo(
    () => SLIDE_TEMPLATES.map((t) => ({ t, slide: slideFromTemplate(t, deck) })),
    // Rebuilt only when the dialog opens or the look changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deck.theme, deck.client],
  );

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal add-slide" role="dialog" aria-modal="true" aria-labelledby="add-slide-title">
        <header className="modal-head">
          <div>
            <h2 id="add-slide-title">Add a slide</h2>
            <p>
              It goes after the slide you have open, or where you clicked +. Client-specific slides start with
              placeholder text.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body">
          {GROUPS.map((g) => {
            const items = previews.filter((p) => p.t.group === g);
            if (!items.length) return null;
            return (
              <section key={g} className="tpl-group">
                <h3>{g}</h3>
                <div className="tpl-grid">
                  {items.map(({ t, slide }) => (
                    // A div, not a button: slides contain buttons of their own.
                    <div
                      key={`${t.block}-${t.name}`}
                      role="button"
                      tabIndex={0}
                      className="tpl"
                      onClick={() => onPick(slideFromTemplate(t, deck))}
                      onKeyDown={(e) =>
                        (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick(slideFromTemplate(t, deck)))
                      }
                    >
                      <Thumb deck={deck} slide={slide} visible={visible} number={1} width={208} />
                      <strong>{t.name}</strong>
                      <span>{t.desc}</span>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
