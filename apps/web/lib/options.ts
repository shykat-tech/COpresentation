'use client';

import { useEffect, useState } from 'react';
import { mergeOptions, type FieldOptions } from '@pm-deck/shared';
import { api } from './api';

/** The values of the "type or pick" fields, one list for every form; read again after a save (it may have added one). */
let current: FieldOptions = mergeOptions();
let readAt = 0;
const listeners = new Set<(o: FieldOptions) => void>();

export function refreshOptions() {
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

export function useOptions(): FieldOptions {
  const [options, setOptions] = useState(current);
  useEffect(() => {
    listeners.add(setOptions);
    setOptions(current);
    if (Date.now() - readAt > 30_000) refreshOptions();
    return () => void listeners.delete(setOptions);
  }, []);
  return options;
}
