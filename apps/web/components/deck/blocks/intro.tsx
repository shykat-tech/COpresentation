'use client';

import { clientOff, linkedLogo, logoClient, type Content, type ContentNode, type ImageElement, type LogoItem, type TextElement } from '@pm-deck/shared';
import { LogoPicker } from '@/components/logos/LogoPicker';
import { slideTheme } from '../theme';
import { cardProps } from '../cards';
import { useSlide } from '../context';
import { X } from 'lucide-react';
import { useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Art, cls, DecoShape, Img, Mark, OptImg, T } from '../elements';
import { layoutOf } from '../layouts';
import { CodesignMark } from '@/components/app/CodesignMark';

const textOf = (c: Content, key: string) => ((c[key] as TextElement | undefined)?.value ?? '');

/** COdesign's logo (the "CO" mark from co.design). Sized by the parent's font size; uses the slide's text color. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cls('wordmark deck-logo', className)}>
      <CodesignMark size={0} className="deck-logo-svg" />
    </span>
  );
}

/**
 * Top-corner mark: "client logo × COdesign" when the deck has a client logo, else just COdesign.
 * An editable slot (`deco.mark`): it can be moved, resized, hidden or replaced with any picture.
 */
export function CoverMark() {
  return (
    <Mark p="deco.mark" className="cover-mark">
      <CoverLockup />
    </Mark>
  );
}

function CoverLockup() {
  const { deck } = useSlide();
  return (
    <>
      {deck.client.logo && (
        <>
          <span className="client-logo-plate">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={deck.client.logo} alt={`${deck.client.name} logo`} />
          </span>
          <span className="mark-x" aria-hidden>
            ×
          </span>
        </>
      )}
      <Wordmark />
    </>
  );
}

export function Cover() {
  return (
    <div className="b-cover">
      <div className="stagger cover-copy">
        <T p="eyebrow" className="eyebrow" />
        <T p="title" as="h1" className="cover-title" />
        <DecoShape p="deco.rule" className="rule" />
        <T p="subtitle" className="cover-sub" />
      </div>
      <div className="cover-art">
        <Art p="art" />
      </div>
      <CoverMark />
    </div>
  );
}

export function Contents() {
  const { visible, goTo, editable } = useSlide();
  const sections = visible.filter((s) => s.block === 'divider');
  return (
    <div className="b-contents">
      <div className="stagger">
        <T p="eyebrow" className="eyebrow" />
        <T p="title" as="h2" className="display" />
      </div>
      <ol className="toc stagger">
        {sections.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => !editable && goTo(s.id)} className="toc-row">
              <span className="toc-num">{textOf(s.content, 'num')}</span>
              <span className="toc-title">{textOf(s.content, 'title')}</span>
              <span className="toc-desc">{textOf(s.content, 'desc')}</span>
            </button>
          </li>
        ))}
      </ol>
      {editable && <p className="hint">Contents update automatically from the section dividers you keep in the deck.</p>}
    </div>
  );
}

export function Divider() {
  return (
    <div className="b-divider stagger">
      <T p="num" className="divider-num" />
      <T p="title" as="h2" className="divider-title" />
      <DecoShape p="deco.rule" className="rule" />
      <T p="desc" className="divider-desc" />
    </div>
  );
}

export function About() {
  const { deck, get, slide } = useSlide();
  const mode = deck.settings.intro === 'custom' ? 'custom' : 'long';
  const line = layoutOf(slide).variant === 'line';
  const stats = (get<Content[]>(`${mode}.stats`) ?? []) as Content[];
  return (
    <div className={cls('b-about', `about-${mode}`)}>
      <div className="stagger">
        <T p={`${mode}.title`} as="h2" className="about-title" lineBeforeLast={line} />
        <T p={`${mode}.body`} className="about-body" />
      </div>
      {stats.length > 0 && (
        <div className="stats stagger">
          {stats.map((_, i) => (
            <div key={i} className="stat" {...cardProps(stats[i], `${mode}.stats.${i}`)}>
              <T p={`${mode}.stats.${i}.value`} className="stat-value" />
              <T p={`${mode}.stats.${i}.label`} className="stat-label" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const emptyImage = (alt: string): ImageElement => ({ kind: 'image', src: '', alt, frame: 'none' });

/** Brand intro in the style of the co.design website hero. Pair it with the Orbs 3D scene. */
export function BrandHero() {
  const { get } = useSlide();
  const logo = get<ImageElement>('logo');
  return (
    <div className="b-hero stagger">
      <div className="hero-logo">{logo?.src ? <Img p="logo" /> : <OptImg p="logo" addLabel="Logo" />}</div>
      {!logo?.src && (
        <Mark p="deco.mark" className="hero-wordmark">
          <Wordmark />
        </Mark>
      )}
      <div className="hero-co">
        <T p="co" as="h1" />
      </div>
      <div className="hero-design">
        <T p="design" as="h1" />
      </div>
      <div className="hero-badge">
        <DecoShape p="deco.dot" className="hero-dot" />
        <T p="badge" />
      </div>
      <div className="hero-tagline">
        <T p="tagline" />
      </div>
    </div>
  );
}

type Client = { name: TextElement; logo: ImageElement };

/** Logo size on the clientele slide (content `logoSize`, 1 = the template's): steps of the − / + buttons. */
const LOGO_SIZES = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2];

export function Clientele() {
  const { deck, slide, get, update, editable } = useSlide();
  const mode = deck.settings.clientele;
  // "+ From library": the wall it was opened from (null = closed).
  const [picking, setPicking] = useState<{ addTo: 'local' | 'international'; byScope: boolean } | null>(null);
  const logoStyle = (get<string>('logoStyle') as string | undefined) ?? 'mono';
  const rawSize = Number(get<number>('logoSize') ?? 1);
  const logoSize = Number.isFinite(rawSize) ? Math.min(2, Math.max(0.5, rawSize)) : 1;
  // Both groups in one wall (content `logoGroups` = 'together'), only when the deck shows both.
  const together = mode === 'both' && get<string>('logoGroups') === 'together';
  const groups: { key: 'local' | 'international'; label: string }[] = [];
  if (mode === 'both' || mode === 'international') groups.push({ key: 'international', label: 'deco.intlLabel' });
  if (mode === 'both' || mode === 'local') groups.push({ key: 'local', label: 'deco.localLabel' });
  const walls: { id: string; label?: string; addTo: 'local' | 'international'; keys: ('local' | 'international')[] }[] = together
    ? [{ id: 'all', addTo: 'international', keys: groups.map((g) => g.key) }]
    : groups.map((g) => ({ id: g.key, label: g.label, addTo: g.key, keys: [g.key] }));
  const listOf = (key: 'local' | 'international') => ((get<ContentNode[]>(key) ?? []) as unknown) as Client[];
  // Every client switched off (e.g. an interactive element took their place): the wall keeps its space, so nothing
  // else moves, but draws nothing. Switching a client back on (Layers) brings it back.
  const wallOff = (keys: ('local' | 'international')[]) => {
    const all = keys.flatMap(listOf);
    return all.length > 0 && all.every(clientOff);
  };
  const allOff = walls.length > 0 && walls.every((w) => wallOff(w.keys));
  const step = (dir: 1 | -1) => {
    const i = LOGO_SIZES.findIndex((v) => v >= logoSize - 0.001);
    const at = i < 0 ? LOGO_SIZES.length - 1 : LOGO_SIZES[i] > logoSize + 0.001 && dir > 0 ? i - 1 : i;
    update('logoSize', LOGO_SIZES[Math.min(LOGO_SIZES.length - 1, Math.max(0, at + dir))]);
  };
  return (
    <div
      className={cls('b-clientele', `logos-${logoStyle}`, together && 'is-together')}
      style={logoSize !== 1 ? ({ '--logo-k': logoSize } as React.CSSProperties) : undefined}
    >
      <div className="clientele-head">
        <div className="stagger">
          <T p="title" as="h2" className="display" />
          <T p="subtitle" className="lead" />
        </div>
        {editable && !allOff && (
          <div className="clientele-tools" onClick={(e) => e.stopPropagation()}>
            <div className="inline-seg">
              <span>Logos</span>
              {(['mono', 'original'] as const).map((v) => (
                <button key={v} type="button" className={cls(logoStyle === v && 'on')} onClick={() => update('logoStyle', v)}>
                  {v === 'mono' ? 'Monochrome' : 'Original colors'}
                </button>
              ))}
            </div>
            <div className="inline-seg" title="Size of every logo on this slide">
              <span>Size</span>
              <button type="button" onClick={() => step(-1)} disabled={logoSize <= 0.5} aria-label="Smaller logos">
                −
              </button>
              <button type="button" className="seg-num" onClick={() => update('logoSize', 1)} title="Back to 100%">
                {Math.round(logoSize * 100)}%
              </button>
              <button type="button" onClick={() => step(1)} disabled={logoSize >= 2} aria-label="Bigger logos">
                +
              </button>
            </div>
            {mode === 'both' && (
              <div className="inline-seg" title="International and local clients: two groups, or one wall">
                <span>Groups</span>
                {(['split', 'together'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={cls((v === 'together') === together && 'on')}
                    onClick={() => update('logoGroups', v)}
                  >
                    {v === 'split' ? 'Separate' : 'Together'}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {walls.map((w) => {
        // Logos only: a client without one shows in the editor, as a place to add it, never to the audience.
        const off = wallOff(w.keys);
        const all = w.keys.flatMap((key) => listOf(key).map((c, i) => ({ key, i, c })));
        const tiles = editable || off ? all : all.filter((t) => t.c.logo?.src && !clientOff(t.c));
        if (!tiles.length && !editable) return null;
        return (
          <section key={w.id} className={cls('client-group', off && 'is-off')}>
            {w.label && <T p={w.label} as="h3" className="eyebrow" />}
            <div className="logo-wall stagger">
              {tiles.map(({ key, i, c }) => (
                <div key={`${key}.${i}`} className={cls('logo-tile', c.logo?.src ? 'has-logo' : 'needs-logo')} title={c.logo?.src ? undefined : 'Only you see this client until it has a logo'}>
                  {c.logo?.src ? (
                    <Img p={`${key}.${i}.logo`} className="logo-img" />
                  ) : (
                    <>
                      <OptImg p={`${key}.${i}.logo`} addLabel="Add logo" />
                      <T p={`${key}.${i}.name`} className="logo-name" />
                    </>
                  )}
                  {editable && (
                    <div className="tile-tools" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="tile-x"
                        aria-label="Remove client"
                        onClick={() => update(key, listOf(key).filter((_, j) => j !== i) as unknown as ContentNode)}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {editable && !off && (
                <button
                  type="button"
                  className="logo-tile add-tile"
                  onClick={(e) => {
                    e.stopPropagation();
                    update(w.addTo, [
                      ...listOf(w.addTo),
                      { name: { kind: 'text', role: 'label', value: 'New client' }, logo: emptyImage('Client logo') },
                    ] as unknown as ContentNode);
                  }}
                >
                  + Add client
                </button>
              )}
              {editable && !off && (
                <button
                  type="button"
                  className="logo-tile add-tile"
                  title="Add clients from the logo library (linked: fixing a logo there fixes it here)"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPicking({ addTo: w.addTo, byScope: together });
                  }}
                >
                  + From library
                </button>
              )}
            </div>
          </section>
        );
      })}
      {picking && (
        <LogoPicker
          multiple
          industry={deck.client.industry}
          tone={slideTheme(deck, slide).tone}
          have={groups.flatMap((g) => listOf(g.key).map((c) => (c.logo && linkedLogo(c.logo) ? c.logo.logo!.id : ''))).filter(Boolean)}
          onClose={() => setPicking(null)}
          onPick={(picked: LogoItem[]) => {
            const shown = groups.map((g) => g.key);
            const into = (l: LogoItem) => (picking.byScope && shown.includes(l.scope) ? l.scope : picking.addTo);
            for (const key of shown) {
              const add = picked.filter((l) => into(l) === key);
              if (add.length) update(key, [...listOf(key), ...add.map(logoClient)] as unknown as ContentNode);
            }
            setPicking(null);
          }}
        />
      )}
    </div>
  );
}

export function Services() {
  const { deck, get } = useSlide();
  const cols = (get<Content[]>('columns') ?? []) as Content[];
  const focus = deck.settings.services;
  return (
    <div className="b-services">
      <div className="stagger">
        <T p="title" as="h2" className="display" />
        <T p="subtitle" className="lead" />
      </div>
      <div className="service-cols stagger">
        {cols.map((c, i) => {
          const items = (c.items as TextElement[]) ?? [];
          const isFocus = focus.includes(c.service as 'tech' | 'design');
          return (
            <div key={i} className={cls('service-col', isFocus ? 'is-focus' : 'is-dim')} {...cardProps(c, `columns.${i}`)}>
              <T p={`columns.${i}.name`} as="h3" className="service-name" />
              <DecoShape p="deco.dash" className="dash" />
              <ul>
                {items.map((_, j) => (
                  <li key={j}>
                    <T p={`columns.${i}.items.${j}`} as="span" />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Awards() {
  const { deck, get, update, editable, slide } = useSlide();
  const items = (get<Content[]>('items') ?? []) as Content[];
  const { variant } = layoutOf(slide);
  const [active, setActive] = useState(0);
  const anyImg = items.some((it) => (it.image as ImageElement | undefined)?.src);
  const add = () =>
    update('items', [
      ...items,
      {
        org: { kind: 'text', role: 'label', value: 'Award name' },
        year: { kind: 'text', role: 'label', value: String(new Date().getFullYear()) },
        title: { kind: 'text', role: 'body', value: 'Category' },
        image: emptyImage('Award'),
      },
    ]);
  const remove = (i: number) => {
    update('items', items.filter((_, j) => j !== i));
    if (i < active) setActive(active - 1);
  };

  if (deck.settings.awards === 'minimal') {
    return (
      <div className="b-awards awards-minimal">
        <T p="title" as="h2" className="eyebrow" />
        <div className="award-strip stagger">
          {items.map((it, i) => (
            <div key={i} className="award-chip">
              {(it.image as ImageElement | undefined)?.src && <Img p={`items.${i}.image`} className="award-chip-img" />}
              <T p={`items.${i}.org`} as="span" className="award-org" />
              <T p={`items.${i}.year`} as="span" className="award-year" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const card = (it: Content, i: number, extra?: string, onPick?: () => void, key: string | number = i) => (
    <div
      key={key}
      className={cls('card award-card', extra, (it.image as ImageElement | undefined)?.src && 'has-img', onPick && 'is-pickable')}
      {...cardProps(it, `items.${i}`)}
      {...(onPick && {
        role: 'button',
        tabIndex: 0,
        'aria-label': 'Show this award large',
        onClick: (e: MouseEvent) => {
          e.stopPropagation();
          onPick();
        },
        onKeyDown: (e: KeyboardEvent) => {
          if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault();
          e.stopPropagation();
          onPick();
        },
      })}
    >
      <div className="award-media">
        <OptImg p={`items.${i}.image`} addLabel="Award image" />
      </div>
      <div className="award-text">
        <T p={`items.${i}.org`} className="award-org" />
        <T p={`items.${i}.year`} className="award-year" />
        <T p={`items.${i}.title`} className="award-title" />
      </div>
      {editable && (
        <button
          type="button"
          className="tile-x card-x"
          aria-label="Remove award"
          onClick={(e) => {
            e.stopPropagation();
            remove(i);
          }}
        >
          <X size={12} />
        </button>
      )}
    </div>
  );
  const addBtn = editable && (
    <button
      type="button"
      className="card add-tile"
      onClick={(e) => {
        e.stopPropagation();
        add();
      }}
    >
      + Add award
    </button>
  );

  if (variant === 'spotlight') {
    const cur = Math.min(active, Math.max(items.length - 1, 0));
    const hero = items[cur];
    return (
      <div className="b-awards">
        <T p="title" as="h2" className="display" />
        <div className={cls('award-spotlight stagger', items.length < 2 && 'is-single', anyImg && 'has-any-img')}>
          {hero && card(hero, cur, 'award-hero', undefined, `hero-${cur}`)}
          {(items.length > 1 || editable) && (
            <div className="award-others">
              {items.map((it, i) => (i === cur ? null : card(it, i, 'award-row', () => setActive(i))))}
              {addBtn}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="b-awards">
      <T p="title" as="h2" className="display" />
      <div className={cls('award-grid stagger', anyImg && 'has-any-img')}>
        {items.map((it, i) => card(it, i, variant === 'list' ? 'award-row' : undefined))}
        {addBtn}
      </div>
    </div>
  );
}
