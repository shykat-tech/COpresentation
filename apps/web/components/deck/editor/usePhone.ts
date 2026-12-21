'use client';

import { useEffect, useState } from 'react';

/** True below 760px wide (phones): the editor shows PhoneDeck instead of the canvas. */
export function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 760px)');
    const on = () => setPhone(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return phone;
}
