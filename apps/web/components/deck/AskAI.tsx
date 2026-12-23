'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp, Loader2, Sparkles, X } from 'lucide-react';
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
 * Ask AI, in the bottom right corner of the canvas (a portal into .stage-frame): the one AI button of the editor. It
 * opens into a field; the chips above it say what the request changes: the selection, this slide, the slides picked in
 * the filmstrip or the whole deck (starting from what is selected). Enter asks, Esc or the × closes it.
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
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const dock = useRef<HTMLDivElement>(null);

  useEffect(() => setHost(slideRef.current?.closest<HTMLElement>('.stage-frame') ?? null), [slideRef]);
  // In the canvas corner: where the slide's own footer lies under the pill (no room beside or below the slide), it
  // shrinks to the sparkle; the zoom buttons in the left corner do the same (data-tight). Messages at the bottom center
  // (SimilarBar, DeckBar) sit between the two, and above the field while it is open (--ask-top).
  useEffect(() => {
    if (!host) return;
    let raf = 0;
    let last = '';
    const tick = () => {
      const s = slideRef.current;
      const d = dock.current;
      if (s && d) {
        const h = host.getBoundingClientRect();
        const r = s.getBoundingClientRect();
        // Slides keep about 7% free at the sides and 3% under the footer.
        const side = r.width * 0.068;
        const low = r.bottom - r.height * 0.03 > h.bottom - 48;
        const compact = low && r.right - side > h.right - 106;
        const tight = low && r.left + side < h.left + 130;
        const reach = d.querySelector<HTMLElement>('.ask-ai-reach');
        const top = d.querySelector('.ask-ai.is-open') ? 56 + (reach ? reach.offsetHeight + 10 : 0) : 0;
        const key = `${compact}|${tight}|${top}`;
        if (key !== last) {
          last = key;
          d.toggleAttribute('data-compact', compact);
          host.toggleAttribute('data-tight', tight);
          host.style.setProperty('--ask-top', `${top}px`);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      host.style.removeProperty('--ask-top');
      host.removeAttribute('data-tight');
    };
  }, [host, slideRef]);
  // A new selection: back to the button (unless the AI is still working on the last one).
  // A sentence half typed stays: picking the element it is about only changes the reach.
  useEffect(() => {
    setScope(start);
    if (!busy && !prompt.trim()) setOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey, picked]);
  const signal = useRef(openSignal);
  useEffect(() => {
    if (signal.current === openSignal) return;
    signal.current = openSignal;
    setOpen(true);
    setTimeout(() => input.current?.focus(), 0);
  }, [openSignal]);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  // Done: close the field again.
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) {
      setOpen(false);
      setPrompt('');
    }
    wasBusy.current = busy;
  }, [busy]);

  if (!host) return null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || busy || deckBusy) return;
    onAsk(scope, prompt.trim());
    // Work across the deck has its own bar: the field closes and the canvas stays free.
    if (scope === 'deck' || scope === 'picked') {
      setOpen(false);
      setPrompt('');
    }
  };
  const expanded = open || busy;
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

  return createPortal(
    <div
      ref={dock}
      className="ask-ai-dock"
      // Clicks here are not "outside the slide": the selection stays.
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {open && !busy && (
        <div className="ask-ai-reach">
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
          {!prompt && !deckBusy && (
            <div className="ask-ai-ideas">
              {(el && el.kind !== 'text' && scope === 'selection' ? [] : IDEAS[scope]).map((t) => (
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
      )}
      {/* The glow: the ring's shades, blurred (mounted with the pill so both flow in step). */}
      <span key={`glow-${targetKey}`} className={cls('ask-ai-glow', busy && 'is-busy')} aria-hidden />
      <form
        key={targetKey}
        className={cls('ask-ai', expanded && 'is-open', busy && 'is-busy', selection ? 'for-element' : 'for-slide')}
        onSubmit={submit}
        aria-busy={busy}
      >
        {!expanded ? (
          <button type="button" className="ask-ai-btn" aria-label="Ask AI" onClick={() => setOpen(true)} title="Ask AI to change the selection, this slide or the whole deck">
            <AiSpark />
            <span className="ask-ai-label">Ask AI</span>
          </button>
        ) : (
          <>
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
                    setOpen(false);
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
              <>
                <button type="button" className="ask-ai-x" onClick={() => setOpen(false)} aria-label="Close">
                  <X size={14} />
                </button>
                <button type="submit" className="ask-ai-go" disabled={!prompt.trim() || deckBusy} aria-label="Ask">
                  <ArrowUp size={15} />
                </button>
              </>
            )}
          </>
        )}
      </form>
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
