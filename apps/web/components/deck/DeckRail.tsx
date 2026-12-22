'use client';

import { Briefcase, Layers, Palette, PlayCircle, Type, Users, X } from 'lucide-react';
import type { Deck } from '@pm-deck/shared';
import { DECK_TABS, DeckPanel, type DeckTab } from './ControlPanel';
import { cls } from './elements';

const TAB_ICON: Record<DeckTab, React.ReactNode> = {
  brand: <Palette size={18} />,
  look: <Layers size={18} />,
  fonts: <Type size={18} />,
  transitions: <PlayCircle size={18} />,
  audience: <Users size={18} />,
  cases: <Briefcase size={18} />,
};

/**
 * Deck-wide settings, one click away: a rail of labelled icons down the left edge; each opens its settings in a
 * drawer beside the canvas (the slide stays in view, so every change shows as it happens). Click again to close.
 */
export function DeckRail({
  deck,
  tab,
  onTab,
  onDeck,
  beforeChange,
  onGoTo,
  onPreview,
}: {
  deck: Deck;
  tab: DeckTab | null;
  onTab: (tab: DeckTab | null) => void;
  /** The editor's persist: a deck, or a change to its latest state. */
  onDeck: (next: Deck | ((d: Deck) => Deck)) => void;
  beforeChange?: () => Promise<void>;
  onGoTo?: (slideId: string) => void;
  onPreview?: () => void;
}) {
  const cur = tab ? DECK_TABS.find((t) => t.id === tab) : undefined;
  return (
    <div className={cls('deck-side', cur && 'is-open')}>
      <nav className="deck-rail" aria-label="Deck settings">
        {DECK_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={cls(t.id === tab && 'on')}
            aria-pressed={t.id === tab}
            title={`${t.label}: ${t.sub}`}
            onClick={() => onTab(t.id === tab ? null : t.id)}
          >
            {TAB_ICON[t.id]}
            <span>{t.short}</span>
          </button>
        ))}
      </nav>
      {cur && (
        <aside className="panel panel-blocks deck-drawer" aria-label={cur.label}>
          <header className="deck-drawer-head">
            <div>
              <h3>{cur.label}</h3>
              <p>{cur.sub}</p>
            </div>
            <button type="button" className="icon-btn" onClick={() => onTab(null)} aria-label="Close" title="Close">
              <X size={16} />
            </button>
          </header>
          <div className="deck-drawer-body">
            <DeckPanel
              tab={cur.id}
              deck={deck}
              onDeck={onDeck}
              onDeckChange={onDeck}
              beforeChange={beforeChange}
              onGoTo={onGoTo}
              onPreview={onPreview}
            />
          </div>
        </aside>
      )}
    </div>
  );
}
