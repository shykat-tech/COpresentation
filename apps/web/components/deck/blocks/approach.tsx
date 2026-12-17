'use client';

import type { Content, TextElement } from '@pm-deck/shared';
import { cardProps } from '../cards';
import { useSlide } from '../context';
import { Art, cls, Ico, Img, T } from '../elements';
import { layoutOf } from '../layouts';

export function Brief() {
  const { get } = useSlide();
  const cards = (get<Content[]>('cards') ?? []) as Content[];
  return (
    <div className="b-brief">
      <div className="stagger">
        <T p="eyebrow" className="eyebrow" />
        <T p="title" as="h2" className="display" />
        <T p="intro" className="lead" />
      </div>
      <div className="cards-3 stagger">
        {cards.map((_, i) => (
          <article key={i} className="card brief-card" {...cardProps(cards[i], `cards.${i}`)}>
            <T p={`cards.${i}.name`} as="h3" className="card-title" />
            <T p="deco.askLabel" as="span" className="eyebrow" />
            <T p={`cards.${i}.ask`} />
            <T p="deco.landLabel" as="span" className="eyebrow" />
            <T p={`cards.${i}.land`} />
            <T p="deco.wantLabel" as="span" className="eyebrow" />
            <T p={`cards.${i}.want`} />
          </article>
        ))}
      </div>
    </div>
  );
}

export function Tone() {
  const { get } = useSlide();
  const options = (get<Content[]>('options') ?? []) as Content[];
  return (
    <div className="b-tone">
      <div className="stagger">
        <T p="eyebrow" className="eyebrow" />
        <T p="title" as="h2" className="display" />
      </div>
      <div className="cards-2 stagger">
        {options.map((_, i) => (
          <article key={i} className="card tone-card" {...cardProps(options[i], `options.${i}`)}>
            <T p={`options.${i}.label`} className="eyebrow" />
            <T p={`options.${i}.desc`} className="card-title" />
            <T p={`options.${i}.quote`} className="tone-quote" />
          </article>
        ))}
      </div>
      <div className="tone-note">
        <T p="noteLabel" className="eyebrow" />
        <T p="note" className="tone-note-text" />
      </div>
    </div>
  );
}

export function WhatWeBuild() {
  const { get, update, editable } = useSlide();
  const options = (get<Content[]>('options') ?? []) as Content[];
  return (
    <div className="b-build">
      <div className="stagger">
        <T p="eyebrow" className="eyebrow" />
        <T p="title" as="h2" className="display" />
        <T p="intro" className="lead" />
      </div>
      <div className="cards-3 stagger">
        {options.map((o, i) => (
          <article
            key={i}
            className={cls('card build-card', o.chosen ? 'is-chosen' : 'is-dim')}
            {...cardProps(o, `options.${i}`)}
          >
            <Ico p={`options.${i}.icon`} size={30} />
            <T p={`options.${i}.name`} as="h3" className="card-title" />
            <T p={`options.${i}.desc`} />
            {o.chosen && <T p="deco.badge" as="span" className="badge" />}
            {editable && !o.chosen && (
              <button
                type="button"
                className="mini-btn"
                onClick={() =>
                  update(
                    'options',
                    options.map((x, j) => ({ ...x, chosen: j === i })),
                  )
                }
              >
                Recommend this
              </button>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

/** Stat cards, e.g. the "Speed" COfactor. */
export function Features() {
  const { get } = useSlide();
  const cards = (get<Content[]>('cards') ?? []) as Content[];
  return (
    <div className="b-features">
      <div className="stagger">
        <T p="eyebrow" className="eyebrow" />
        <T p="title" as="h2" className="display" />
      </div>
      <div className="cards-3 stagger">
        {cards.map((_, i) => (
          <article key={i} className="card feature-card" {...cardProps(cards[i], `cards.${i}`)}>
            <Ico p={`cards.${i}.icon`} size={40} />
            <T p={`cards.${i}.value`} className="feature-value" />
            <T p={`cards.${i}.desc`} />
          </article>
        ))}
      </div>
    </div>
  );
}

/** Title + points + line art, e.g. "Mobile first". */
export function Feature() {
  const { get } = useSlide();
  const points = (get<TextElement[]>('points') ?? []) as TextElement[];
  return (
    <div className="b-feature">
      <div className="stagger feature-copy">
        <T p="eyebrow" className="eyebrow" />
        <T p="title" as="h2" className="display" />
        <ul className="points">
          {points.map((_, i) => (
            <li key={i}>
              <T p={`points.${i}`} as="span" />
            </li>
          ))}
        </ul>
      </div>
      <div className="feature-art">
        <Art p="art" />
      </div>
    </div>
  );
}
