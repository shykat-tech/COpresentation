'use client';

import { useEffect, useState } from 'react';
import type { BrandKit, Deck } from '@pm-deck/shared';
import { api } from './api';
import { useKept } from './deleteLater';

let cache: BrandKit[] | null = null;
let loading: Promise<BrandKit[]> | null = null;
const subs = new Set<(k: BrandKit[]) => void>();

/** The brand kits library, fetched once per tab and shared by every screen. */
export function useBrandKits(): BrandKit[] | null {
  const [kits, setKits] = useState(cache);
  useEffect(() => {
    subs.add(setKits);
    if (!cache && !loading)
      loading = api
        .listBrandKits()
        .catch(() => [])
        .then((k) => {
          cache = k;
          subs.forEach((f) => f(k));
          return k;
        });
    return () => {
      subs.delete(setKits);
    };
  }, []);
  return useKept('kit', kits);
}

export function setBrandKits(next: BrandKit[]) {
  cache = next;
  subs.forEach((f) => f(next));
}

/** A deck dressed in a kit: brand color, fonts, client logo; the kit's colors become swatches in color pickers. */
export function applyKit(deck: Deck, kit: BrandKit): Deck {
  const primary = kit.colors[0]?.hex;
  const logo = kit.logos[0]?.src;
  return {
    ...deck,
    client: logo ? { ...deck.client, logo } : deck.client,
    theme: {
      ...deck.theme,
      brand: primary ? { ...deck.theme.brand, primary, secondary: kit.colors[1]?.hex ?? deck.theme.brand.secondary } : deck.theme.brand,
      fonts: kit.fonts.display || kit.fonts.body ? { ...deck.theme.fonts, ...kit.fonts } : deck.theme.fonts,
      brandKit: { id: kit.id, name: kit.name, colors: kit.colors.map((c) => c.hex) },
    },
  };
}
