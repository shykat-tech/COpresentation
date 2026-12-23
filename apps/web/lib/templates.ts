'use client';

import { useEffect, useState } from 'react';
import { FREE_KEY, STARTER_TEMPLATE_IDS, type Deck, type Slide, type TemplateSummary } from '@pm-deck/shared';
import { api } from './api';
import { useKept } from './deleteLater';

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
  return { templates: useKept('template', templates), error, reload: () => setN((x) => x + 1) };
}

/** The template to start from: `id` while it is on the list, else the house one, else the first there is. */
export function startTemplate(templates: TemplateSummary[] | null, id?: string): string {
  const [house] = STARTER_TEMPLATE_IDS;
  if (!templates?.length) return id ?? house;
  return [id, house].find((x) => templates.some((t) => t.id === x)) ?? templates[0].id;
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
 * Pages PMs can add to a deck (Add slide) as the template made them: every page of a page template (Graphite, Line) and
 * the interactive slides of the others; the deck's own template first. Loaded when asked (they're large), once per visit.
 */
export function useLiveSlides(deck: Deck, open: boolean) {
  const [groups, setGroups] = useState<{ id: string; title: string; client: string; slides: Slide[] }[]>([]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const ids = [...new Set([deck.templateId, ...STARTER_TEMPLATE_IDS])].filter((id): id is string => !!id && id !== deck.id);
    void Promise.all(ids.map(templateOnce)).then((list) => {
      if (!live) return;
      setGroups(
        list
          // A removed template's pages stay only for the decks made from it.
          .filter((t): t is Deck => !!t && (!t.template?.removed || t.id === deck.templateId))
          .map((t) => ({ id: t.id, title: t.title, client: t.client.name, slides: t.slides.filter((s) => (s.fixed ? !s.hidden : !s.hidden && hasWidget(s))) }))
          .filter((g) => g.slides.length),
      );
    });
    return () => {
      live = false;
    };
  }, [open, deck.id, deck.templateId]);
  return groups;
}
