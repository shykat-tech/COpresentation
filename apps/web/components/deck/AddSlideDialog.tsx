'use client';

import { useEffect, useMemo } from 'react';
import { X } from 'lucide-react';
import { blankPrices, renameClient, slideType, type Deck, type Slide } from '@pm-deck/shared';
import { hasWidget, useLiveSlides } from '@/lib/templates';
import { SLIDE_TEMPLATES, slideFromTemplate, type SlideTemplate } from './slideTemplates';
import { Thumb } from './Thumb';

/** The picker's sections: slide types, body slides split by what they're for. */
const GROUPS: { title: string; match: (t: SlideTemplate) => boolean }[] = [
  { title: 'Title', match: (t) => slideType(t.slide) === 'title' },
  { title: 'Section break', match: (t) => slideType(t.slide) === 'section' },
  ...(['Opening', 'COdesign', 'Client pitch', 'Investment'] as const).map((g) => ({
    title: `Body · ${g}`,
    match: (t: SlideTemplate) => slideType(t.slide) === 'body' && t.group === g,
  })),
  { title: 'Closing', match: (t) => slideType(t.slide) === 'closing' },
  { title: 'Interactive · built in', match: (t) => t.group === 'Interactive' },
];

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

  // Pages from the templates (a copy each, exactly as the template made it).
  const live = useLiveSlides(deck, true);
  const own = live.filter((g) => g.id === deck.templateId);
  const others = live.filter((g) => g.id !== deck.templateId);
  const liveCopy = (s: Slide, client: string): Slide => {
    // The template's own client and prices stay behind.
    const { section: _s, fill: _f, notes: _n, ...rest } = blankPrices(renameClient(structuredClone(s), client, deck.client, deck.theme.fonts));
    return { ...rest, id: `${s.id}-${Math.random().toString(36).slice(2, 7)}`, hidden: false };
  };

  // Previews use this deck's theme and client, with the template's placeholder text.
  const previews = useMemo(
    () => SLIDE_TEMPLATES.map((t) => ({ t, slide: slideFromTemplate(t, deck) })),
    // Rebuilt only when the dialog opens or the look changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deck.theme, deck.client, deck.slides.length],
  );

  const pages = (g: (typeof live)[number]) => (
            <section key={g.id} className="tpl-group">
              <h3>{g.id === deck.templateId ? `This deck’s template · ${g.title}` : `Pages from ${g.title}`}</h3>
              <div className="tpl-grid">
                {g.slides.map((s) => (
                  <div
                    key={s.id}
                    role="button"
                    tabIndex={0}
                    className="tpl"
                    onClick={() => onPick(liveCopy(s, g.client))}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick(liveCopy(s, g.client)))}
                  >
                    <Thumb deck={deck} slide={s} visible={visible} number={1} width={208} />
                    <strong>{s.label}</strong>
                    <span>{hasWidget(s) ? 'Interactive: try it when presenting' : 'As in the template: change the words'}</span>
                  </div>
                ))}
              </div>
            </section>
  );

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal add-slide" role="dialog" aria-modal="true" aria-labelledby="add-slide-title">
        <header className="modal-head">
          <div>
            <h2 id="add-slide-title">Add a slide</h2>
            <p>
              It goes after the slide you have open, or where you clicked +, in the design this deck gives slides of
              its type. Client-specific slides start with placeholder text.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body">
          {own.map(pages)}
          {GROUPS.map((g) => {
            const items = previews.filter((p) => g.match(p.t));
            if (!items.length) return null;
            return (
              <section key={g.title} className="tpl-group">
                <h3>{g.title}</h3>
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
          {others.map(pages)}
        </div>
      </div>
    </div>
  );
}
