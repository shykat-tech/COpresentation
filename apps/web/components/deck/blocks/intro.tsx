'use client';

import type { Content, ContentNode, ImageElement, TextElement } from '@pm-deck/shared';
import { useSlide } from '../context';
import { X } from 'lucide-react';
import { useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Art, cls, Img, OptImg, T } from '../elements';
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

/** Top-corner mark: "client logo × COdesign" when the deck has a client logo, else just COdesign. */
export function CoverMark() {
  const { deck } = useSlide();
  return (
    <div className="cover-mark">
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
    </div>
  );
}

export function Cover() {
  return (
    <div className="b-cover">
      <div className="stagger cover-copy">
        <T p="eyebrow" className="eyebrow" />
        <T p="title" as="h1" className="cover-title" />
        <span className="rule" />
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
      <span className="rule" />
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
            <div key={i} className="stat">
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
      {!logo?.src && <Wordmark className="hero-wordmark" />}
      <div className="hero-co">
        <T p="co" as="h1" />
      </div>
      <div className="hero-design">
        <T p="design" as="h1" />
      </div>
      <div className="hero-badge">
        <span className="hero-dot" />
        <T p="badge" />
      </div>
      <div className="hero-tagline">
        <T p="tagline" />
      </div>
    </div>
  );
}

type Client = { name: TextElement; logo: ImageElement };

export function Clientele() {
  const { deck, get, update, editable } = useSlide();
  const mode = deck.settings.clientele;
  const logoStyle = (get<string>('logoStyle') as string | undefined) ?? 'mono';
  const groups: { key: 'local' | 'international'; name: string }[] = [];
  if (mode === 'both' || mode === 'international') groups.push({ key: 'international', name: 'International' });
  if (mode === 'both' || mode === 'local') groups.push({ key: 'local', name: 'Local' });
  return (
    <div className={cls('b-clientele', `logos-${logoStyle}`)}>
      <div className="clientele-head">
        <div className="stagger">
          <T p="title" as="h2" className="display" />
          <T p="subtitle" className="lead" />
        </div>
        {editable && (
          <div className="inline-seg" onClick={(e) => e.stopPropagation()}>
            <span>Logos</span>
            {(['mono', 'original'] as const).map((v) => (
              <button key={v} type="button" className={cls(logoStyle === v && 'on')} onClick={() => update('logoStyle', v)}>
                {v === 'mono' ? 'Monochrome' : 'Original colors'}
              </button>
            ))}
          </div>
        )}
      </div>
      {groups.map((g) => {
        const list = ((get<ContentNode[]>(g.key) ?? []) as unknown) as Client[];
        return (
          <section key={g.key} className="client-group">
            <h3 className="eyebrow">{g.name}</h3>
            <div className="logo-wall stagger">
              {list.map((c, i) => (
                <div key={i} className={cls('logo-tile', c.logo?.src && 'has-logo')}>
                  {c.logo?.src ? (
                    <Img p={`${g.key}.${i}.logo`} className="logo-img" />
                  ) : (
                    <T p={`${g.key}.${i}.name`} className="logo-name" />
                  )}
                  {editable && (
                    <div className="tile-tools" onClick={(e) => e.stopPropagation()}>
                      {!c.logo?.src && <OptImg p={`${g.key}.${i}.logo`} addLabel="Logo" />}
                      <button
                        type="button"
                        className="tile-x"
                        aria-label="Remove client"
                        onClick={() => update(g.key, list.filter((_, j) => j !== i) as unknown as ContentNode)}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {editable && (
                <button
                  type="button"
                  className="logo-tile add-tile"
                  onClick={(e) => {
                    e.stopPropagation();
                    update(g.key, [
                      ...list,
                      { name: { kind: 'text', role: 'label', value: 'New client' }, logo: emptyImage('Client logo') },
                    ] as unknown as ContentNode);
                  }}
                >
                  + Add client
                </button>
              )}
            </div>
          </section>
        );
      })}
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
            <div key={i} className={cls('service-col', isFocus ? 'is-focus' : 'is-dim')}>
              <T p={`columns.${i}.name`} as="h3" className="service-name" />
              <span className="dash" />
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

export function CaseStudy() {
  const { get } = useSlide();
  const tags = (get<TextElement[]>('tags') ?? []) as TextElement[];
  return (
    <div className="b-case">
      <div className="stagger case-copy">
        <T p="name" as="h2" className="case-name" />
        <T p="by" className="case-by" />
        <ul className="case-tags">
          {tags.map((_, i) => (
            <li key={i}>
              <T p={`tags.${i}`} as="span" />
            </li>
          ))}
        </ul>
      </div>
      <div className="case-media">
        <Img p="image" />
      </div>
      <Wordmark className="case-mark" />
    </div>
  );
}
