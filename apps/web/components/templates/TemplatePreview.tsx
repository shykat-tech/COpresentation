'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { slideType, slideTypeLabel, type Deck, type TemplateSummary } from '@pm-deck/shared';
import { Thumb } from '@/components/deck/Thumb';
import { cls } from '@/components/deck/elements';
import { useTemplates } from '@/lib/templates';

/** A deck holding only the template's preview slides: enough for the slide renderer. */
export function previewDeck(t: TemplateSummary): Deck | null {
  if (!t.theme || !t.settings) return null;
  return {
    id: t.id,
    title: t.title,
    client: t.client,
    createdBy: t.createdBy,
    createdVia: t.createdVia,
    updatedAt: t.updatedAt,
    theme: t.theme,
    settings: t.settings,
    slides: t.previews,
  };
}

/**
 * A template at a glance: its title slide large, then its section break, body and closing slides small.
 * Renders once near the screen (slides are real SlideViews, as stills).
 */
export function TemplatePreview({
  tpl,
  view = 'stack',
}: {
  tpl: TemplateSummary;
  /** stack: the small slides in a row under the title slide · cover: the title slide alone */
  view?: 'stack' | 'cover';
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: '400px' });
    io.observe(el);
    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, []);
  const deck = useMemo(() => previewDeck(tpl), [tpl]);
  const [main, ...others] = tpl.previews;
  const rest = view === 'cover' ? [] : others;
  const gap = 6;
  const n = rest.length;
  const small = n ? Math.floor((width - gap * (n - 1)) / n) : 0;
  return (
    <div className="tpl-preview" ref={box}>
      {deck && near && width > 0 && main && (
        <>
          <Thumb deck={deck} slide={main} visible={deck.slides} number={1} width={width} eager />
          {rest.length > 0 && (
            <div className="tpl-preview-row">
              {rest.map((s, i) => (
                <div key={s.id} className="tpl-preview-small" title={slideTypeLabel(slideType(s))}>
                  <Thumb deck={deck} slide={s} visible={deck.slides} number={i + 2} width={small} eager />
                  <span>{slideTypeLabel(slideType(s))}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** One page of a template, as wide as its box (the gallery on the Templates page). */
export function TemplateSlide({ tpl, page = 0 }: { tpl: TemplateSummary; page?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const deck = useMemo(() => previewDeck(tpl), [tpl]);
  const slide = tpl.previews[page] ?? tpl.previews[0];
  return (
    <div className="tpl-slide" ref={box}>
      {deck && slide && width > 0 && <Thumb key={slide.id} deck={deck} slide={slide} visible={deck.slides} number={page + 1} width={width} eager />}
    </div>
  );
}

/**
 * Pick a template (new-deck wizard, Switch template): the library as selectable cards.
 * `value` = the picked template's id; `exclude` leaves one out (the deck's own, when it is a template).
 */
export function TemplatePicker({
  value,
  onChange,
  exclude,
}: {
  value: string | undefined;
  onChange: (id: string, tpl: TemplateSummary) => void;
  exclude?: string;
}) {
  const { templates, error } = useTemplates();
  if (error) return <p className="form-error">{error}</p>;
  if (!templates) return <div className="tpl-pick">{[0, 1, 2].map((i) => <div key={i} className="tpl-pick-card skeleton" />)}</div>;
  const list = templates.filter((t) => t.id !== exclude);
  if (!list.length) return <p className="fine-note">No other templates yet.</p>;
  return (
    <div className="tpl-pick" role="radiogroup" aria-label="Template">
      {list.map((t) => (
        // A div, not a button: slides contain buttons of their own.
        <div
          key={t.id}
          role="radio"
          tabIndex={0}
          aria-checked={value === t.id}
          className={cls('tpl-pick-card', value === t.id && 'on')}
          onClick={() => onChange(t.id, t)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onChange(t.id, t))}
        >
          <TemplatePreview tpl={t} />
          {value === t.id && (
            <span className="tpl-pick-flag">
              <Check size={13} strokeWidth={2.5} /> Selected
            </span>
          )}
          <span className="tpl-pick-name">
            <b>{t.title}</b>
            {t.template?.official && <em className="tpl-badge">COdesign</em>}
            {value === t.id && <Check size={15} className="tpl-pick-check" />}
          </span>
          {t.template?.description && <small>{t.template.description}</small>}
        </div>
      ))}
    </div>
  );
}
