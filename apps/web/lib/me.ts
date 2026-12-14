'use client';

import { useEffect, useState } from 'react';

/**
 * Until sign-in lands, people type their name once and it is kept in this browser.
 * It is used for "added by" on references and the activity feed, not for security.
 */
const KEY = 'pmdeck.name';
const EVENT = 'pmdeck:name';

export function getMyName(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

export function setMyName(name: string) {
  const clean = name.trim().slice(0, 80);
  try {
    if (clean) window.localStorage.setItem(KEY, clean);
    else window.localStorage.removeItem(KEY);
  } catch {
    /* private mode: name lasts for this page only */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** `null` until read on the client (avoids a hydration mismatch). */
export function useMyName(): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setName(getMyName());
    read();
    window.addEventListener(EVENT, read);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener(EVENT, read);
      window.removeEventListener('storage', read);
    };
  }, []);
  return name;
}
