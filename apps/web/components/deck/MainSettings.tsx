'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { DEFAULT_SCENE, deckPalette, FREE_KEY, getAt, setAt, type Content, type Deck, type Slide, type SurfaceMode, type TextElement } from '@pm-deck/shared';
import { Slider } from '@/components/controls';
import { cls } from './elements';

const isText = (el: unknown): el is TextElement => !!el && typeof el === 'object' && (el as { kind?: string }).kind === 'text';

/** The slide's headline: the block's own title, or on pages made of free elements the largest text. */
export function headlinePath(content: Content): string | null {
  for (const key of ['title', 'name', 'tagline']) {
    const el = getAt(content, key);
    if (isText(el) && !el.hidden) return key;
  }
  const free = getAt(content, FREE_KEY);
  if (!Array.isArray(free)) return null;
  let best: { path: string; size: number } | null = null;
  free.forEach((el, i) => {
    if (!isText(el) || el.hidden || el.lock || !el.value.trim()) return;
    const size = (el.style?.size ?? 1.4) * (el.style?.scale ?? 1) * (el.box?.scale ?? 1);
    if (!best || size > best.size) best = { path: `${FREE_KEY}.${i}`, size };
  });
  return (best as { path: string } | null)?.path ?? null;
}

/** Its words, on one line. */
export function headlineText(content: Content): string {
  const path = headlinePath(content);
  return path ? (getAt(content, path) as TextElement).value.replace(/\s+/g, ' ') : '';
}

type Change = (change: (content: Content) => Content) => void;

/** The headline's words, typed here or on the slide. */
export function HeadlineField({ slide, onContent }: { slide: Slide; onContent: Change }) {
  const path = headlinePath(slide.content);
  const el = path ? (getAt(slide.content, path) as TextElement) : null;
  if (!path || !el) return null;
  return (
    <div className="main-set" data-setting="headline">
      <label htmlFor="set-headline">Headline</label>
      <textarea
        id="set-headline"
        key={`${slide.id}|${el.value}`}
        className="field"
        rows={2}
        defaultValue={el.value}
        disabled={!!el.lock}
        title={el.lock ? 'This text is locked' : undefined}
        onBlur={(e) => {
          const value = e.target.value.trim();
          if (value && value !== el.value) onContent((c) => setAt(c, path, { ...(getAt(c, path) as TextElement), value }));
          else e.target.value = el.value;
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === 'Escape') {
            e.currentTarget.value = el.value;
            e.currentTarget.blur();
          }
        }}
      />
    </div>
  );
}

/** The headline's size, against what the design gives it. */
export function HeadlineSize({ slide, onContent }: { slide: Slide; onContent: Change }) {
  const path = headlinePath(slide.content);
  const el = path ? (getAt(slide.content, path) as TextElement) : null;
  if (!path || !el || el.lock) return null;
  return (
    <div className="main-set">
      <Slider
        setting="headline-size"
        label="Headline size"
        value={el.style?.scale ?? 1}
        min={0.5}
        max={2}
        step={0.05}
        def={1}
        unit="percent"
        onChange={(scale) =>
          onContent((c) => {
            const now = getAt(c, path) as TextElement;
            return setAt(c, path, { ...now, style: { ...now.style, scale } });
          })
        }
      />
    </div>
  );
}

/** Page color as swatches: the deck's own, dark, light, the brand color, or any color. */
export function PageColors({ deck, slide, onSlide }: { deck: Deck; slide: Slide; onSlide: (patch: Partial<Slide>) => void }) {
  const surface = slide.surface ?? 'deck';
  const [own, setOwn] = useState<string | null>(null);
  const custom = own ?? slide.surfaceColor ?? '#e9e4da';
  const dark = '#0a0a0b';
  const light = '#f6f5f2';
  const list: { value: SurfaceMode; label: string; color: string }[] = [
    { value: 'deck', label: `Deck (${deck.theme.base === 'dark' ? 'dark' : 'light'})`, color: deck.theme.base === 'dark' ? dark : light },
    { value: 'dark', label: 'Dark', color: dark },
    { value: 'light', label: 'Light', color: light },
    { value: 'brand', label: 'Brand color', color: deck.theme.brand.primary },
  ];
  return (
    <div className="main-set" data-setting="theme">
      <span className="main-set-label">Page color</span>
      <div className="page-colors" role="radiogroup" aria-label="Page color">
        {list.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={surface === o.value}
            aria-label={o.label}
            title={o.label}
            className={cls('page-color', surface === o.value && 'on')}
            style={{ background: o.color }}
            onClick={() => onSlide({ surface: o.value })}
          >
            {o.value === 'deck' && <span style={{ color: deck.theme.base === 'dark' ? '#fff' : '#111' }}>Auto</span>}
          </button>
        ))}
        <label
          className={cls('page-color is-own', surface === 'custom' && 'on')}
          title="Any color"
          style={surface === 'custom' ? { background: custom } : undefined}
        >
          {surface !== 'custom' && <Plus size={15} aria-hidden />}
          <input
            type="color"
            aria-label="Any page color"
            value={custom}
            onChange={(e) => {
              setOwn(e.target.value);
              onSlide({ surface: 'custom', surfaceColor: e.target.value });
            }}
            onBlur={() => setOwn(null)}
          />
        </label>
      </div>
    </div>
  );
}

/** Hues that suit every scene, on dark and light pages. */
const HUES: [string, string][] = [
  ['#f5b942', 'Gold'],
  ['#ff6b3d', 'Coral'],
  ['#ff4f8b', 'Rose'],
  ['#8b5cf6', 'Violet'],
  ['#3b82f6', 'Blue'],
  ['#1fb6c9', 'Teal'],
  ['#16b67f', 'Green'],
  ['#a9adb8', 'Silver'],
];

/** The background scene's color, one click each: from the slide, the client's colors, a few that always work, any color. */
export function SceneColors({ deck, slide, onSlide }: { deck: Deck; slide: Slide; onSlide: (patch: Partial<Slide>) => void }) {
  const scene = { ...DEFAULT_SCENE, ...slide.scene };
  const now = scene.color?.toLowerCase();
  const client = deckPalette(deck).slice(0, 3);
  const list = [...client.map((c, i): [string, string] => [c, i ? 'Client color' : 'Brand color']), ...HUES.filter(([c]) => !client.some((x) => x.toLowerCase() === c))].slice(0, 10);
  const own = !!now && !list.some(([c]) => c.toLowerCase() === now);
  const pick = (color: string | undefined) => {
    const next = { ...scene, color };
    if (!color) delete next.color;
    onSlide({ scene: next });
  };
  return (
    <div className="main-set" data-setting="color">
      <span className="main-set-label">Background color</span>
      <div className="dots" role="radiogroup" aria-label="Background color">
        <button type="button" role="radio" aria-checked={!now} aria-label="Auto" title="Auto: follows the slide" className={cls('dot is-auto', !now && 'on')} onClick={() => pick(undefined)}>
          A
        </button>
        {list.map(([c, name]) => (
          <button key={c} type="button" role="radio" aria-checked={now === c.toLowerCase()} aria-label={name} title={name} className={cls('dot', now === c.toLowerCase() && 'on')} style={{ background: c }} onClick={() => pick(c)} />
        ))}
        <label className={cls('dot is-any', own && 'on')} title="Any color" style={own ? { background: now } : undefined}>
          {!own && <Plus size={14} aria-hidden />}
          <input type="color" aria-label="Any background color" value={now ?? list[0][0]} onChange={(e) => pick(e.target.value)} />
        </label>
      </div>
    </div>
  );
}
