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
  widget: 'Ask AI can’t change interactive HTML yet: edit its code',
};
const SLIDE_PLACEHOLDER = 'Ask AI about this slide, e.g. “shorter, for a CEO” or “add an interactive map of their stores”';

/**
 * Ask AI, floating at the bottom center of the canvas (a portal into .stage-frame): a glowing button that pops up
 * when something is selected (and stays for the whole slide when nothing is), and opens into an input on click.
 * Enter asks, Esc or the × closes it. While the AI works the field shows a sweep of light.
 */
export function AskAI({
  slideRef,
  element,
  targetKey,
  busy,
  onAsk,
}: {
  slideRef: { current: HTMLElement | null };
  /** The selected element it works on; null = the whole slide. */
  element: DeckElement | null;
  /** Changes when the selection changes: replays the pop-up and closes the field. */
  targetKey: string;
  busy: boolean;
  onAsk: (instruction: string) => void;
}) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const dock = useRef<HTMLDivElement>(null);

  useEffect(() => setHost(slideRef.current?.closest<HTMLElement>('.stage-frame') ?? null), [slideRef]);
  // Follow the slide's bottom center (the slide moves and resizes with the panels and the window).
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
        // Zoomed in, the slide can be bigger than the canvas: stay on its visible part.
        const left = Math.max(r.left, h.left);
        const right = Math.min(r.right, h.right);
        const cx = (left + right) / 2 - h.left;
        const bottom = Math.max(0, h.bottom - r.bottom) + 20;
        const w = Math.max(0, right - left);
        const key = `${cx}|${bottom}|${w}`;
        if (key !== last) {
          last = key;
          d.style.left = `${cx}px`;
          d.style.bottom = `${bottom}px`;
          d.style.setProperty('--slide-w', `${w}px`);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [host, slideRef]);
  // A new selection: back to the button (unless the AI is still working on the last one).
  useEffect(() => {
    if (!busy) {
      setOpen(false);
      setPrompt('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);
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
  const label = element ? 'Ask AI' : 'Ask AI about this slide';
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || busy) return;
    onAsk(prompt.trim());
  };
  const expanded = open || busy;

  return createPortal(
    <div
      ref={dock}
      className="ask-ai-dock"
      // Clicks here are not "outside the slide": the selection stays.
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {/* The glow: a blurred copy of the ring, travelling with it (mounted with the pill so both turn in step). */}
      <span key={`glow-${targetKey}`} className={cls('ask-ai-glow', busy && 'is-busy')} aria-hidden>
        <i />
      </span>
      <form
        key={targetKey}
        className={cls('ask-ai', expanded && 'is-open', busy && 'is-busy', element ? 'for-element' : 'for-slide')}
        onSubmit={submit}
        aria-busy={busy}
      >
        {!expanded ? (
          <button type="button" className="ask-ai-btn" onClick={() => setOpen(true)} title={label}>
            <AiSpark />
            <span className="ask-ai-label">{label}</span>
          </button>
        ) : (
          <>
            <AiSpark />
            <input
              ref={input}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!busy) setOpen(false);
                }
              }}
              placeholder={busy ? (element ? 'Working on it…' : 'Reworking the slide… (anything interactive takes a minute)') : element ? PLACEHOLDER[element.kind] : SLIDE_PLACEHOLDER}
              disabled={busy}
              aria-label={element ? 'Ask AI to change this element' : 'Ask AI to change this slide'}
            />
            {busy ? (
              <span className="ask-ai-go">
                <Loader2 size={15} className="spin" />
              </span>
            ) : (
              <>
                <button type="button" className="ask-ai-x" onClick={() => setOpen(false)} aria-label="Close">
                  <X size={14} />
                </button>
                <button type="submit" className="ask-ai-go" disabled={!prompt.trim()} aria-label="Ask">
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

/** The sparkle, in the AI color (CSS --ai-c). */
function AiSpark() {
  return (
    <span className="ask-ai-spark" aria-hidden>
      <Sparkles size={16} className="ask-ai-icon" strokeWidth={1.9} />
    </span>
  );
}
