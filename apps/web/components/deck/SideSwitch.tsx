'use client';

import { PanelRight } from 'lucide-react';
import { cls } from './elements';

/** What the right panel holds: the open slide's settings, or the deck's. */
export type PanelSide = 'slide' | 'deck';

/** Pinned at the top of the right panel: "This slide | Whole deck", and the button that hides the panel. */
export function SideSwitch({ side, onSide, onClose }: { side: PanelSide; onSide: (side: PanelSide) => void; onClose?: () => void }) {
  return (
    <div className="side-switch">
      <div className="side-tabs" role="tablist" aria-label="Settings for">
        {(['slide', 'deck'] as const).map((s) => (
          <button key={s} type="button" role="tab" aria-selected={side === s} className={cls(side === s && 'on')} onClick={() => onSide(s)}>
            {s === 'slide' ? 'This slide' : 'Whole deck'}
          </button>
        ))}
      </div>
      {onClose && (
        <button type="button" className="icon-btn panel-hide" onClick={onClose} title="Hide the settings" aria-label="Hide the settings">
          <PanelRight size={16} />
        </button>
      )}
    </div>
  );
}
