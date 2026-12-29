'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search } from 'lucide-react';
import type { DeckTab } from './ControlPanel';
import { cls } from './elements';

/** Where a setting lives: a deck drawer tab, or the slide inspector. `setting` = its data-setting id. */
export type SettingPlace = { deck: DeckTab; setting?: string } | { slide: true; setting?: string };

/** Every setting PMs reach for, with the words they might type for it. */
export const SETTINGS: { label: string; place: SettingPlace; keywords?: string }[] = [
  // Deck · Client & brand
  { label: 'Client logo', place: { deck: 'brand', setting: 'client-logo' }, keywords: 'brand image upload' },
  { label: 'Brand kit', place: { deck: 'brand', setting: 'brand-kit' }, keywords: 'colors fonts logo' },
  { label: 'Brand colors', place: { deck: 'brand', setting: 'brand-colors' }, keywords: 'primary secondary neutral palette hex' },
  // Deck · Look
  { label: 'Template', place: { deck: 'look', setting: 'template' }, keywords: 'switch design style save as template' },
  { label: 'Default page theme', place: { deck: 'look', setting: 'default-page-theme' }, keywords: 'dark light base deck' },
  { label: 'Style layers', place: { deck: 'look', setting: 'style-layers' }, keywords: 'regular premium immersive' },
  { label: 'Line art colors', place: { deck: 'look', setting: 'line-art-colors' }, keywords: 'drawing illustration stroke weight default' },
  { label: 'Content slides style', place: { deck: 'look', setting: 'content-slides-use' }, keywords: 'layer default' },
  // Deck · Fonts
  { label: 'Font pairings', place: { deck: 'fonts', setting: 'font-pairings' }, keywords: 'typography pair combination preset' },
  { label: 'Heading font', place: { deck: 'fonts', setting: 'heading-font' }, keywords: 'typography display title typeface' },
  { label: 'Text font', place: { deck: 'fonts', setting: 'text-font' }, keywords: 'typography body typeface' },
  // Deck · Transitions
  { label: 'Deck transition', place: { deck: 'transitions' }, keywords: 'fade push zoom cut animation slide change' },
  { label: 'Transition duration', place: { deck: 'transitions', setting: 'duration' }, keywords: 'speed time seconds' },
  {
    label: 'One continuous background',
    place: { deck: 'transitions', setting: 'one-continuous-background' },
    keywords: 'scene blend',
  },
  // Deck · Audience
  { label: 'Client relationship', place: { deck: 'audience', setting: 'client-relationship' }, keywords: 'new existing retainer' },
  { label: 'Intro', place: { deck: 'audience', setting: 'intro' }, keywords: 'about hero long short' },
  { label: 'Clientele', place: { deck: 'audience', setting: 'clientele' }, keywords: 'clients logos local international' },
  { label: 'Awards', place: { deck: 'audience', setting: 'awards' }, keywords: 'recognition minimal' },
  { label: 'Services pitched', place: { deck: 'audience', setting: 'tech' }, keywords: 'tech creative design team' },
  { label: 'Case studies', place: { deck: 'cases' }, keywords: 'works projects portfolio' },
  // This slide
  { label: 'Slide name', place: { slide: true, setting: 'slide-name' }, keywords: 'rename title label' },
  { label: 'Slide type', place: { slide: true, setting: 'type' }, keywords: 'title section break body closing kind' },
  { label: 'Page theme', place: { slide: true, setting: 'theme' }, keywords: 'dark light surface color background' },
  { label: 'Accent', place: { slide: true, setting: 'accent' }, keywords: 'brand highlight neutral' },
  { label: 'Slide style', place: { slide: true, setting: 'style' }, keywords: 'regular premium immersive layer' },
  { label: 'Slide transition', place: { slide: true, setting: 'transition' }, keywords: 'fade push zoom cut' },
  { label: 'Layout', place: { slide: true, setting: 'layout' }, keywords: 'split centered arrangement' },
  { label: 'Line art', place: { slide: true, setting: 'line-art' }, keywords: 'illustration' },
  { label: 'Card background', place: { slide: true, setting: 'background' }, keywords: 'cards fill' },
  { label: 'Card border', place: { slide: true, setting: 'border' }, keywords: 'cards outline stroke' },
  { label: 'Card corners', place: { slide: true, setting: 'corners' }, keywords: 'cards radius rounded' },
  { label: 'Background scene', place: { slide: true, setting: 'scene' }, keywords: 'aurora silk mesh drift halo horizon planet ribbed glass threads lines tide sea blocks columns pulse dots shader immersive' },
  { label: 'Scene color', place: { slide: true, setting: 'color' }, keywords: 'background tint' },
  { label: 'Scene intensity', place: { slide: true, setting: 'scene-intensity' }, keywords: 'background strength' },
  { label: 'Scene distortion', place: { slide: true, setting: 'scene-noise' }, keywords: 'wind noise background' },
  { label: 'Scene speed', place: { slide: true, setting: 'scene-speed' }, keywords: 'motion animation background' },
  { label: 'Grain', place: { slide: true, setting: 'scene-grain' }, keywords: 'film noise texture' },
  { label: 'Mouse response', place: { slide: true, setting: 'scene-mouse' }, keywords: 'pointer interactive' },
  { label: 'Scene size', place: { slide: true, setting: 'scene-size' }, keywords: 'zoom scale background' },
];

export interface SearchItem {
  id: string;
  label: string;
  group: string;
  keywords?: string;
  kbd?: string;
  run: () => void;
}

/** Ctrl+K: type a setting or an action and jump straight to it. */
export function SettingsSearch({ items, onClose }: { items: SearchItem[]; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return items;
    return items
      .map((it) => {
        const label = it.label.toLowerCase();
        const hay = `${label} ${it.group.toLowerCase()} ${it.keywords ?? ''}`;
        if (!words.every((w) => hay.includes(w))) return null;
        // Label matches first, label starts best.
        const score = (label.startsWith(words[0]) ? 0 : label.includes(words[0]) ? 1 : 2);
        return { it, score };
      })
      .filter((x): x is { it: SearchItem; score: number } => !!x)
      .sort((a, b) => a.score - b.score)
      .map((x) => x.it);
  }, [q, items]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (it: SearchItem | undefined) => {
    if (!it) return;
    onClose();
    // After the palette is gone (focus moves to what it opens).
    requestAnimationFrame(it.run);
  };

  // Group headings in the order the items come.
  let lastGroup = '';
  return (
    <div className="palette-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Search settings and actions">
        <div className="palette-input">
          <Search size={16} aria-hidden />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search settings and actions… e.g. grain, font, transition"
            aria-label="Search settings and actions"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => Math.min(found.length - 1, a + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(0, a - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                choose(found[active]);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onClose();
              }
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="palette-list" ref={list} role="listbox">
          {found.length === 0 && <p className="palette-empty">Nothing called “{q}”.</p>}
          {found.map((it, i) => {
            const head = it.group !== lastGroup ? it.group : null;
            lastGroup = it.group;
            return (
              <div key={it.id}>
                {head && <div className="palette-group">{head}</div>}
                <button
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  data-active={i === active}
                  className={cls(i === active && 'on')}
                  onPointerMove={() => setActive(i)}
                  onClick={() => choose(it)}
                >
                  <span>{it.label}</span>
                  {it.kbd && <kbd>{it.kbd}</kbd>}
                  {i === active && <CornerDownLeft size={13} className="palette-enter" aria-hidden />}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
