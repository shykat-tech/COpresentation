'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  applyDesign,
  applyDesignTo,
  canEditTemplate,
  designKey,
  isSimilar,
  similarSlides,
  type Deck,
  type Slide,
} from '@pm-deck/shared';
import { api } from '@/lib/api';
import { notify } from '@/lib/dialog';

/** How long "Applied · Undo" stays up. */
const UNDO_MS = 10_000;

export interface SimilarOffer {
  /** Slides like the open one whose design differs from it now. */
  targets: Slide[];
  /** The bar is up: the open slide's design changed since it was opened, and look-alikes differ. */
  open: boolean;
  /** The deck's template can take the change too (the person may edit it). Null = no template / not allowed. */
  template: { id: string; title: string } | null;
  /** Just applied: the slides as they were, for Undo. */
  undo: { count: number; before: Slide[] } | null;
  apply: (toTemplate: boolean) => Promise<void>;
  undoApply: () => void;
  dismiss: () => void;
}

/**
 * "Apply to similar slides": after the open slide's design changes (not its words), offer to give the same design to
 * every other slide of its type (section breaks, closing…; body slides of the same block). Optionally the deck's
 * template takes it too. Applied changes can be undone for a few seconds; `applyNow` serves the filmstrip menu.
 */
export function useSimilarOffer({
  deck,
  current,
  deckRef,
  flushSlide,
  persist,
  me,
  canEdit,
}: {
  deck: Deck | null;
  current: Slide | undefined;
  deckRef: MutableRefObject<Deck | null>;
  flushSlide: MutableRefObject<(() => void) | null>;
  persist: (change: Deck | ((d: Deck) => Deck)) => void;
  me: { id: string; admin: boolean };
  canEdit: boolean;
}) {
  const key = useMemo(() => (current ? designKey(current) : ''), [current]);
  /** The open slide's design when it was opened (or last applied / dismissed). */
  const [base, setBase] = useState<{ id: string; key: string } | null>(null);
  const [undo, setUndo] = useState<SimilarOffer['undo']>(null);
  const undoTimer = useRef<number | undefined>(undefined);

  // A newly opened slide: its design as it is now is the starting point.
  useEffect(() => {
    if (current && base?.id !== current.id) {
      setBase({ id: current.id, key });
      setUndo(null);
    }
  }, [current, base?.id, key]);
  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  const changed = !!current && base?.id === current.id && base.key !== key;
  const targets = useMemo(() => {
    if (!changed || !deck || !current) return [];
    return similarSlides(deck, current).filter((s) => designKey(applyDesign(current, s)) !== designKey(s));
  }, [changed, deck, current]);

  // The deck's template, if this person may change it (fetched once per template).
  const templateId = deck && !deck.template ? deck.templateId : undefined;
  const [template, setTemplate] = useState<SimilarOffer['template']>(null);
  useEffect(() => {
    setTemplate(null);
    if (!templateId || !canEdit) return;
    let live = true;
    api
      .getTemplate(templateId)
      .then((t) => live && canEditTemplate(t, me) && setTemplate({ id: t.id, title: t.title }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [templateId, canEdit, me]);

  const remember = useCallback((before: Slide[]) => {
    window.clearTimeout(undoTimer.current);
    setUndo({ count: before.length, before });
    undoTimer.current = window.setTimeout(() => setUndo(null), UNDO_MS);
  }, []);

  /** Give `ids` the design of slide `fromId` (as saved, with the open slide's last edits). */
  const applyFrom = useCallback(
    (fromId: string, ids: string[]) => {
      flushSlide.current?.();
      const d = deckRef.current;
      const from = d?.slides.find((s) => s.id === fromId);
      if (!d || !from || !ids.length) return null;
      const before = d.slides.filter((s) => ids.includes(s.id));
      persist(applyDesignTo(d, from, ids));
      remember(before);
      return from;
    },
    [deckRef, flushSlide, persist, remember],
  );

  const saveToTemplate = useCallback(async (from: Slide, tplId: string) => {
    try {
      const tpl = await api.getTemplate(tplId);
      const slides = tpl.slides.map((s) => (isSimilar(from, s) ? applyDesign(from, s) : s));
      if (!tpl.slides.some((s) => isSimilar(from, s))) slides.push({ ...structuredClone(from), hidden: false });
      await api.saveDeck({ ...tpl, slides });
    } catch (err) {
      void notify({ title: 'The template was not updated', message: (err as Error).message });
    }
  }, []);

  const apply = useCallback(
    async (toTemplate: boolean) => {
      if (!current) return;
      const from = applyFrom(
        current.id,
        targets.map((s) => s.id),
      );
      setBase({ id: current.id, key });
      if (from && toTemplate && template) await saveToTemplate(from, template.id);
    },
    [current, targets, key, applyFrom, template, saveToTemplate],
  );

  /** Filmstrip menu: apply a slide's design to its look-alikes without waiting for an edit. */
  const applyNow = useCallback(
    (slideId: string) => {
      const d = deckRef.current;
      const from = d?.slides.find((s) => s.id === slideId);
      if (!d || !from) return;
      const ids = similarSlides(d, from)
        .filter((s) => designKey(applyDesign(from, s)) !== designKey(s))
        .map((s) => s.id);
      if (!ids.length) {
        void notify({ title: 'Nothing to change', message: 'The similar slides already look like this one.', tone: 'info' });
        return;
      }
      applyFrom(slideId, ids);
      if (current?.id === slideId) setBase({ id: slideId, key });
    },
    [deckRef, applyFrom, current?.id, key],
  );

  const undoApply = useCallback(() => {
    if (!undo) return;
    const back = new Map(undo.before.map((s) => [s.id, s]));
    persist((d) => ({ ...d, slides: d.slides.map((s) => back.get(s.id) ?? s) }));
    window.clearTimeout(undoTimer.current);
    setUndo(null);
  }, [undo, persist]);

  const dismiss = useCallback(() => {
    if (current) setBase({ id: current.id, key });
    setUndo(null);
  }, [current, key]);

  const offer: SimilarOffer = {
    targets,
    open: canEdit && targets.length > 0,
    template,
    undo,
    apply,
    undoApply,
    dismiss,
  };
  return { offer, applyNow };
}
