'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, Loader2, Sparkles } from 'lucide-react';
import type { DeckElement } from '@pm-deck/shared';
import { cls } from './elements';

const PLACEHOLDER: Record<DeckElement['kind'], string> = {
  text: 'Ask AI, e.g. “make this more polite” or “shorter, more confident”',
  image: 'Ask AI, e.g. “show this in a phone mockup”',
  button: 'Ask AI, e.g. “make the label more inviting”',
  icon: 'Ask AI, e.g. “pick an icon that means security”',
  lineart: 'Ask AI, e.g. “use something about growth”',
  shape: 'Ask AI, e.g. “use a softer color”',
  table: 'Ask AI, e.g. “add a row for maintenance” or “fill in a realistic timeline”',
  chart: 'Ask AI, e.g. “show growth over 5 years” or “make it a donut”',
  embed: 'Ask AI, e.g. “turn autoplay on”',
  widget: 'Ask AI, e.g. “add a third plan” or “show it as a map”',
};
const KIND: Record<DeckElement['kind'], string> = {
  text: 'text',
  image: 'picture',
  button: 'button',
  icon: 'icon',
  lineart: 'drawing',
  shape: 'shape',
  table: 'table',
  chart: 'chart',
  embed: 'embed',
  widget: 'interactive part',
};
const PLACEHOLDERS: Record<Exclude<AskScope, 'selection'>, string> = {
  slide: 'Ask AI, e.g. “shorter, for a CEO” or “add an interactive map of their stores”',
  picked: 'Ask AI, e.g. “make these pages light” or “shorter texts”',
  deck: 'Ask AI, e.g. “more confident tone everywhere” or “rename Website to Platform”',
};
/** One-click starts for each reach: they fill the field, to finish or send. */
const IDEAS: Record<AskScope, string[]> = {
  selection: ['Shorter', 'More confident', 'Fix the grammar'],
  slide: ['Add an interactive demo of this', 'Shorter, clearer texts', 'Make this page light'],
  picked: ['Shorter, clearer texts', 'Make these pages dark', 'Same tone on all of them'],
  deck: ['Shorter, clearer texts on every slide', 'Fix grammar and spelling', 'Suggest a better order', 'Make the headings larger'],
};

/** How far one request reaches. */
export type AskScope = 'selection' | 'slide' | 'picked' | 'deck';

/** Ask AI beyond the open slide (DeckEditor → SlideView → here). */
export interface DeckAsk {
  ask: (instruction: string, scope: 'picked' | 'deck') => void;
  /** Slides picked in the filmstrip. */
  picked: number;
  busy: boolean;
  /** Grows by one to open the field from elsewhere (bulk bar, Ctrl+K). */
  openSignal: number;
}

/**
 * Ask AI: a small button in the middle under the canvas (a portal into .ask-slot) that opens into the one AI field of the
 * editor; left empty, it folds back. Over it: ideas to start from, and once it is in use, what the request changes: the selection, this slide,
 * the slides picked in the filmstrip or the whole deck (starting from what is selected). Enter asks, Esc leaves it.
 */
export function AskAI({
  slideRef,
  selection,
  targetKey,
  slideType,
  picked,
  deckBusy,
  openSignal,
  busy,
  onAsk,
}: {
  slideRef: { current: HTMLElement | null };
  /** What's selected on the slide; `element` when it is a single element (null: a card or several). */
  selection: { count: number; element: DeckElement | null } | null;
  /** Changes when the selection changes: replays the pop-up and closes the field. */
  targetKey: string;
  slideType: string;
  picked: number;
  /** Ask AI is working on the deck (its own bar shows how far it is). */
  deckBusy: boolean;
  openSignal: number;
  /** Ask AI is working on this slide. */
  busy: boolean;
  onAsk: (scope: AskScope, instruction: string) => void;
}) {
  const start: AskScope = picked > 1 ? 'picked' : selection ? 'selection' : 'slide';
  const [scope, setScope] = useState<AskScope>(start);
  const [host, setHost] = useState<HTMLElement | null>(null);
  /** The field is in use (focus inside). */
  const [open, setOpen] = useState(false);
  /** Unfolded from its button. */
  const [on, setOn] = useState(false);
  const [prompt, setPrompt] = useState('');
  const dock = useRef<HTMLDivElement>(null);
  const typed = useRef('');
  typed.current = prompt;
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => setHost(slideRef.current?.closest('.stage-col')?.querySelector<HTMLElement>('.ask-slot') ?? null), [slideRef]);
  // A new selection changes the reach; a sentence half typed stays.
  useEffect(() => {
    setScope(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey, picked]);
  const signal = useRef(openSignal);
  useEffect(() => {
    if (signal.current === openSignal) return;
    signal.current = openSignal;
    setOn(true);
    setTimeout(() => input.current?.focus(), 0);
  }, [openSignal]);
  /** The keyboard left it: with nothing typed it folds back into its button. */
  const left = () =>
    setTimeout(() => {
      if (dock.current?.contains(document.activeElement)) return;
      setOpen(false);
      if (!typed.current.trim()) setOn(false);
    }, 0);
  // Done: empty the field again.
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) {
      setOpen(false);
      setOn(false);
      setPrompt('');
    }
    wasBusy.current = busy;
  }, [busy]);

  if (!host) return null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || busy || deckBusy) return;
    onAsk(scope, prompt.trim());
    // Work across the deck has its own bar: the field is free again.
    if (scope === 'deck' || scope === 'picked') {
      input.current?.blur();
      setPrompt('');
    }
  };
  const el = selection?.element ?? null;
  const scopes: { id: AskScope; label: string; hint: string }[] = [
    ...(selection
      ? [{ id: 'selection' as const, label: el ? `This ${KIND[el.kind]}` : selection.count > 1 ? `${selection.count} selected` : 'This card', hint: 'Only what is selected on the slide' }]
      : []),
    { id: 'slide', label: 'This slide', hint: `Everything on the open slide (${slideType.toLowerCase()}), its background too` },
    ...(picked > 1 ? [{ id: 'picked' as const, label: `${picked} slides`, hint: 'The slides picked in the filmstrip' }] : []),
    { id: 'deck', label: 'Whole deck', hint: 'Every slide: words, look, order, fonts and colors' },
  ];
  const placeholder = deckBusy
    ? 'Ask AI is still working on the deck…'
    : scope === 'selection'
      ? el
        ? PLACEHOLDER[el.kind]
        : 'Ask AI, e.g. “shorter, same length each”'
      : PLACEHOLDERS[scope];

  const scopesOn = !busy && (open || !!selection || picked > 1);

  if (!on && !busy) {
    return createPortal(
      <div className="ask-ai-dock is-shut" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="ask-ai"
          title="Change this slide or the whole deck in your own words"
          onClick={() => {
            setOn(true);
            setTimeout(() => input.current?.focus(), 0);
          }}
        >
          <AiSpark />
          {prompt.trim() ? 'Ask AI: go on typing' : 'Ask AI'}
        </button>
      </div>,
      host,
    );
  }

  return createPortal(
    <div
      ref={dock}
      className={cls('ask-ai-dock', open && 'is-open')}
      // Clicks here are not "outside the slide": the selection stays.
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onFocus={() => setOpen(true)}
      onBlur={left}
    >
      <div className="ask-ai-reach">
        {scopesOn && (
          <div className="ask-ai-scopes" role="radiogroup" aria-label="What Ask AI changes">
            {scopes.map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={scope === o.id}
                className={cls('ask-ai-scope', scope === o.id && 'on')}
                title={o.hint}
                onClick={() => {
                  setScope(o.id);
                  input.current?.focus();
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
        {!busy && !prompt && !deckBusy && (
          <div className="ask-ai-ideas">
            {(el && el.kind !== 'text' && scope === 'selection' ? [] : IDEAS[scope].slice(0, scope === 'selection' || !scopesOn ? 3 : 2)).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setPrompt(t);
                  input.current?.focus();
                }}
              >
                {t}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="ask-ai-field">
        {/* The glow: the ring's shades, blurred, while it is in use or at work. */}
        <span className={cls('ask-ai-glow', busy && 'is-busy')} aria-hidden />
        <form className={cls('ask-ai is-open', busy && 'is-busy')} onSubmit={submit} aria-busy={busy}>
          <AiSpark />
          {busy ? (
            <span className="ask-ai-status" role="status" title={prompt}>
              {scope === 'selection' ? 'Working on it…' : 'Reworking the slide… (anything interactive takes a minute)'}
            </span>
          ) : (
            <input
              ref={input}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  e.currentTarget.blur();
                  setOn(false);
                }
              }}
              placeholder={placeholder}
              aria-label={`Ask AI to change ${scopes.find((o) => o.id === scope)?.label.toLowerCase() ?? 'this slide'}`}
            />
          )}
          {busy ? (
            <span className="ask-ai-go">
              <Loader2 size={15} className="spin" />
            </span>
          ) : (
            <button type="submit" className="ask-ai-go" disabled={!prompt.trim() || deckBusy} aria-label="Ask">
              <ArrowUp size={15} />
            </button>
          )}
        </form>
      </div>
    </div>,
    host,
  );
}

/** The sparkle, drawn in a gradient of the AI's shades (CSS --ai-1…3). */
function AiSpark() {
  return (
    <span className="ask-ai-spark" aria-hidden>
      <Sparkles size={17} className="ask-ai-icon" strokeWidth={2} stroke="url(#ask-ai-shades)">
        <defs>
          <linearGradient id="ask-ai-shades" gradientUnits="userSpaceOnUse" x1="2" y1="4" x2="22" y2="20">
            <stop offset="0" className="ask-ai-stop-1" />
            <stop offset="0.5" className="ask-ai-stop-2" />
            <stop offset="1" className="ask-ai-stop-3" />
          </linearGradient>
        </defs>
      </Sparkles>
    </span>
  );
}
