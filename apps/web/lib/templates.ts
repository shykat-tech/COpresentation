'use client';

import { useEffect, useState } from 'react';
import { FREE_KEY, STARTER_TEMPLATE_IDS, type Deck, type Slide, type TemplateSummary } from '@pm-deck/shared';
import { api } from './api';

/** The templates library, loaded once per page (with a reload after changes). */
export function useTemplates() {
  const [templates, setTemplates] = useState<TemplateSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    api
      .listTemplates()
      .then((list) => live && (setTemplates(list), setError(null)))
      .catch((err) => live && setError((err as Error).message));
    return () => {
      live = false;
    };
  }, [n]);
  return { templates, setTemplates, error, reload: () => setN((x) => x + 1) };
}

const fetched = new Map<string, Promise<Deck | null>>();

/** A template, fetched once per page visit (null when it can't be read). */
function templateOnce(id: string): Promise<Deck | null> {
  let p = fetched.get(id);
  if (!p) {
    p = api.getTemplate(id).catch(() => null);
    fetched.set(id, p);
  }
  return p;
}

/** A slide holds interactive HTML. */
export const hasWidget = (s: Slide) =>
  Array.isArray(s.content[FREE_KEY]) && (s.content[FREE_KEY] as { kind?: string }[]).some((el) => el?.kind === 'widget');

/**
 * Live slides PMs can add to a deck (Add slide): the interactive slides of the deck's own template, then of the
 * other starter templates. Loaded when asked (they're large), once per page visit.
 */
export function useLiveSlides(deck: Deck, open: boolean) {
  const [groups, setGroups] = useState<{ id: string; title: string; slides: Slide[] }[]>([]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const ids = [...new Set([deck.templateId, ...STARTER_TEMPLATE_IDS])].filter((id): id is string => !!id && id !== deck.id);
    void Promise.all(ids.map(templateOnce)).then((list) => {
      if (!live) return;
      setGroups(
        list
          .filter((t): t is Deck => !!t)
          .map((t) => ({ id: t.id, title: t.title, slides: t.slides.filter((s) => !s.hidden && hasWidget(s)) }))
          .filter((g) => g.slides.length),
      );
    });
    return () => {
      live = false;
    };
  }, [open, deck.id, deck.templateId]);
  return groups;
}
