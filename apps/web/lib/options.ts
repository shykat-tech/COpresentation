'use client';

import { useEffect, useState } from 'react';
import { mergeOptions, type FieldOption, type FieldOptions, type OptionKind } from '@pm-deck/shared';
import { api } from './api';
import { deleteLater, useKept } from './deleteLater';

/** The values of the "type or pick" fields, one list for every form; read again after a save (it may have added one). */
let current: FieldOptions = mergeOptions();
let readAt = 0;
const listeners = new Set<(o: FieldOptions) => void>();

export function refreshOptions(olderThan = 0) {
  if (olderThan && Date.now() - readAt < olderThan) return;
  readAt = Date.now();
  api
    .fieldOptions()
    .then((o) => {
      current = o;
      listeners.forEach((l) => l(o));
    })
    // Suggestions only: keep the ones we have, and try again with the next form.
    .catch(() => void (readAt = 0));
}

/** The list for one field, without what was just removed. */
export function useOptions(kind: OptionKind): FieldOption[] {
  const [options, setOptions] = useState(current);
  useEffect(() => {
    listeners.add(setOptions);
    setOptions(current);
    refreshOptions(30_000);
    return () => void listeners.delete(setOptions);
  }, []);
  return useKept('option', options[kind]);
}

/** Off the list for everyone, with the usual 10-second Undo. */
export const removeOption = (o: FieldOption) =>
  deleteLater({ kind: 'option', id: o.id, path: `/options/${o.id}`, text: `Removed “${o.value}” from the list`, onDone: () => refreshOptions() });
