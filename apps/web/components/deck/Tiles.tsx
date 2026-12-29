'use client';

import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cls } from './elements';

interface TileSet {
  nav: HTMLElement | null;
  active: string | undefined;
  pick: (name: string) => void;
  /** A tile says it is there; the answer takes it away again. */
  join: (name: string) => () => void;
}
const TileContext = createContext<TileSet | null>(null);

/** The tile picked last in each set (`memory`), so the next slide or the next thing selected opens on the same one. */
const lastPicked = new Map<string, string>();

/**
 * The settings of the right panel as a few tiles; under them, only the picked one's settings. Each `Tile` brings its own
 * button (drawn up in the row of tiles) and its settings, so a tile can come from any component inside.
 */
export function Tiles({ memory, small, value, onPick, label, children }: { memory: string; small?: boolean; value?: string; onPick?: (name: string) => void; label: string; children: ReactNode }) {
  const [nav, setNav] = useState<HTMLElement | null>(null);
  const [names, setNames] = useState<string[]>([]);
  const [picked, setPicked] = useState(() => lastPicked.get(memory));
  const join = useCallback((name: string) => {
    setNames((l) => [...l, name]);
    return () => setNames((l) => l.filter((x) => x !== name));
  }, []);
  const active = value ?? (picked && names.includes(picked) ? picked : names[0]);
  const set = useMemo<TileSet>(
    () => ({
      nav,
      active,
      join,
      pick: (name) => {
        lastPicked.set(memory, name);
        setPicked(name);
        onPick?.(name);
      },
    }),
    [nav, active, join, memory, onPick],
  );
  return (
    <TileContext.Provider value={set}>
      <div className={cls('tiles', small && 'is-small')} ref={setNav} role="group" aria-label={label} hidden={names.length < 2} />
      {children}
    </TileContext.Provider>
  );
}

/** One group of settings. `now` = what it is set to (the tooltip); `lazy` = its settings are only drawn while picked. */
export function Tile({ name, title, icon, now, section, className, lazy, children }: { name: string; title: string; icon: ReactNode; now?: string; section?: string; className?: string; lazy?: boolean; children: ReactNode }) {
  const set = useContext(TileContext);
  const id = useId();
  const join = set?.join;
  useLayoutEffect(() => join?.(name), [join, name]);
  if (!set) return null;
  const on = set.active === name;
  return (
    <>
      {set.nav &&
        createPortal(
          <button type="button" className="tile" id={id} data-tile={name} aria-pressed={on} title={now ? `${title}: ${now}` : title} onClick={() => set.pick(name)}>
            {icon}
            <span>{title}</span>
          </button>,
          set.nav,
        )}
      {/* `aria-labelledby` also leads flashSetting (editor/reveal.ts) to the tile that shows this. */}
      <div className={cls('tile-body', className)} role="region" aria-labelledby={id} hidden={!on} data-section={section}>
        {(on || !lazy) && children}
      </div>
    </>
  );
}

/**
 * "This slide" shows one thing at a time: while something on the slide is selected, only its settings; else the slide's.
 * The button at the top goes from one to the other (`data-show`, also pressed by flashSetting).
 */
export function SelectionSwitch({ slot, art, children }: { slot?: (el: HTMLElement | null) => void; art?: ReactNode; children: ReactNode }) {
  const holder = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(false);
  /** The slide's settings, asked for while something is selected. */
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    slot?.(el);
    // EditBar draws the selection's settings in here (a portal), anew for each thing selected.
    const look = () => {
      setSelected(el.childElementCount > 0);
      setAway(false);
    };
    look();
    const mo = new MutationObserver(look);
    mo.observe(el, { childList: true });
    return () => {
      mo.disconnect();
      slot?.(null);
    };
  }, [slot]);
  const on = selected && !away;
  return (
    <>
      {selected && (
        <button type="button" className="sel-switch" data-show={on ? 'slide' : 'selection'} onClick={() => setAway(on)}>
          {on ? <ChevronLeft size={15} /> : null}
          {on ? 'Slide settings' : 'Back to what is selected'}
          {on ? null : <ChevronRight size={15} />}
        </button>
      )}
      <div hidden={!on}>
        <div className="sel-slot" ref={holder} />
        {art}
      </div>
      <div hidden={on}>{children}</div>
    </>
  );
}
