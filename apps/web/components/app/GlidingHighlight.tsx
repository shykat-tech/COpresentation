'use client';

import { useEffect } from 'react';

/** Rows of buttons where one is picked: page tabs, segmented controls, theme switch, the editor's side tabs. */
const GROUPS = '.tabs, .seg, .seg-mini, .inline-seg, .side-tabs, .theme-switch';
const PICKED = ':is(button, a):is([aria-pressed="true"], [aria-checked="true"], [aria-selected="true"], [aria-current="page"], .on)';
const EASE = 'cubic-bezier(0.3, 1.25, 0.4, 1)';
const MS = 380;

/** The one picked button of a group; null when none or several are on (bold + italic are switches, not a choice). */
function pickedIn(group: Element): HTMLElement | null {
  const on = group.querySelectorAll<HTMLElement>(PICKED);
  return on.length === 1 ? on[0] : null;
}

/** Slides the highlight from where it was to the button picked now. */
function glide(group: HTMLElement, from: DOMRect, prev: HTMLElement, next: HTMLElement) {
  // The new button's own look, past its color transition.
  for (const b of [prev, next]) b.style.transition = 'none';
  const look = getComputedStyle(next);
  const style = { background: look.background, borderRadius: look.borderRadius, boxShadow: look.boxShadow };
  const to = next.getBoundingClientRect();
  const box = group.getBoundingClientRect();
  const x = (r: DOMRect) => `${r.left - box.left - group.clientLeft + group.scrollLeft}px`;
  const y = (r: DOMRect) => `${r.top - box.top - group.clientTop + group.scrollTop}px`;
  if (getComputedStyle(group).position === 'static') group.dataset.gliding = 'static';
  else group.dataset.gliding = '';

  const pill = document.createElement('span');
  pill.className = 'glide-pill';
  pill.setAttribute('aria-hidden', 'true');
  Object.assign(pill.style, style);
  group.append(pill);
  const place = (r: DOMRect) => ({ left: x(r), top: y(r), width: `${r.width}px`, height: `${r.height}px` });
  const run = pill.animate([place(from), place(to)], { duration: MS, easing: EASE, fill: 'both' });
  const bare = next.animate([{ background: 'transparent', boxShadow: 'none' }, { background: 'transparent', boxShadow: 'none' }], MS);
  const done = () => {
    bare.cancel();
    pill.remove();
    for (const b of [prev, next]) b.style.transition = '';
    if (!group.querySelector('.glide-pill')) delete group.dataset.gliding;
  };
  run.onfinish = done;
  run.oncancel = done;
}

/**
 * One listener for the whole app: when a click picks another button of a group, its highlight slides over from the last
 * one (CSS 70). A new filter row gets it by using one of the classes above; nothing to wire up.
 */
export function GlidingHighlight() {
  useEffect(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onClick = (e: MouseEvent) => {
      const group = (e.target as Element | null)?.closest?.<HTMLElement>(GROUPS);
      if (!group || calm.matches) return;
      const prev = pickedIn(group);
      if (!prev) return;
      // Still sliding from the last click: go on from where it is.
      const moving = group.querySelector('.glide-pill');
      const from = (moving ?? prev).getBoundingClientRect();
      // After React has drawn the new choice, before the browser paints it.
      requestAnimationFrame(() => {
        // The editor's side tabs are drawn anew with each side: go on in the new row.
        const row = group.isConnected ? group : document.querySelector<HTMLElement>(`.${group.classList[0]}`);
        const next = row && pickedIn(row);
        if (!next || next === prev || !from.width) return;
        moving?.getAnimations().forEach((a) => a.cancel());
        glide(row, from, prev, next);
      });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  return null;
}
