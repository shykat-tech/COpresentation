'use client';

import type { ReactNode } from 'react';
import { Building2, Film, Images, Sun, Type, Users } from 'lucide-react';
import { DEFAULT_TRANSITION, fontById, type Deck } from '@pm-deck/shared';
import { DECK_TABS, DeckPanel, type DeckTab } from './ControlPanel';
import { TRANSITIONS } from './transitions';
import { SideSwitch, type PanelSide } from './SideSwitch';
import { Tile, Tiles } from './Tiles';

const at = { size: 18, strokeWidth: 1.6 };
const ICONS: Record<DeckTab, ReactNode> = {
  brand: <Building2 {...at} />,
  look: <Sun {...at} />,
  fonts: <Type {...at} />,
  transitions: <Film {...at} />,
  audience: <Users {...at} />,
  cases: <Images {...at} />,
};

/** The right panel on "Whole deck": a tile per group and the settings of the picked one, beside the slide so every change shows. */
export function DeckSettings({
  deck,
  tab,
  onTab,
  onDeck,
  beforeChange,
  onGoTo,
  onPreview,
  onSide,
  onClose,
}: {
  deck: Deck;
  tab: DeckTab;
  onTab: (tab: DeckTab) => void;
  /** The editor's persist: a deck, or a change to its latest state. */
  onDeck: (next: Deck | ((d: Deck) => Deck)) => void;
  beforeChange?: () => Promise<void>;
  onGoTo?: (slideId: string) => void;
  onPreview?: () => void;
  onSide: (side: PanelSide) => void;
  onClose: () => void;
}) {
  const cur = DECK_TABS.find((t) => t.id === tab) ?? DECK_TABS[0];
  const works = new Set(deck.slides.map((s) => s.workId).filter(Boolean)).size;
  const now: Record<DeckTab, string | undefined> = {
    brand: deck.client.name,
    look: deck.theme.base === 'dark' ? 'Dark pages' : 'Light pages',
    fonts: fontById(deck.theme.fonts?.display)?.label ?? 'Poppins',
    transitions: TRANSITIONS.find((t) => t.value === (deck.theme.transition ?? DEFAULT_TRANSITION).kind)?.label,
    audience: { new: 'New client', existing: 'Existing client', retainer: 'Retainer' }[deck.settings.relationship],
    cases: works ? `${works} shown` : 'None',
  };
  return (
    <aside className="panel panel-right panel-blocks deck-drawer" aria-label="Deck settings">
      <SideSwitch side="deck" onSide={onSide} onClose={onClose} />
      <Tiles memory="deck" label="Deck settings" value={cur.id} onPick={(id) => onTab(id as DeckTab)}>
        {DECK_TABS.map((t) => (
          <Tile
            key={t.id}
            name={t.id}
            title={t.short}
            now={now[t.id]}
            icon={t.id === 'brand' ? <i style={{ background: deck.theme.brand.primary }} /> : ICONS[t.id]}
            lazy
          >
            <DeckPanel tab={t.id} deck={deck} onDeck={onDeck} onDeckChange={onDeck} beforeChange={beforeChange} onGoTo={onGoTo} onPreview={onPreview} />
          </Tile>
        ))}
      </Tiles>
    </aside>
  );
}
