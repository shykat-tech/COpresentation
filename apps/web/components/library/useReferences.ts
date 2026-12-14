'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReferenceItem } from '@pm-deck/shared';
import { api, type ReferenceFacets, type ReferenceFilters } from '@/lib/api';

/** Library items for the given filters; refreshes while any screenshot is still being taken. */
export function useReferences(filters: ReferenceFilters) {
  const [items, setItems] = useState<ReferenceItem[] | null>(null);
  const [facets, setFacets] = useState<ReferenceFacets | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(filters);
  const keyRef = useRef(key);
  keyRef.current = key;

  const load = useCallback(async () => {
    const requested = key;
    try {
      const list = await api.listReferences(JSON.parse(requested) as ReferenceFilters);
      if (keyRef.current === requested) {
        setItems(list);
        setError(null);
      }
    } catch (err) {
      if (keyRef.current === requested) setError((err as Error).message);
    }
  }, [key]);

  const loadFacets = useCallback(() => {
    api.referenceFacets().then(setFacets).catch(() => undefined);
  }, []);

  useEffect(() => {
    const t = setTimeout(load, 200); // debounce typing in the search box
    return () => clearTimeout(t);
  }, [load]);
  useEffect(loadFacets, [loadFacets]);

  const pending = items?.some((i) => i.shotStatus === 'pending') ?? false;
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [pending, load]);

  const replace = useCallback(
    (item: ReferenceItem) => {
      setItems((list) => {
        if (!list) return [item];
        return list.some((i) => i.id === item.id) ? list.map((i) => (i.id === item.id ? item : i)) : [item, ...list];
      });
      loadFacets();
    },
    [loadFacets],
  );
  const drop = useCallback((id: string) => setItems((list) => list?.filter((i) => i.id !== id) ?? null), []);

  return { items, facets, error, reload: load, replace, drop };
}
