'use client';

import { useCallback, useRef, useState, type MutableRefObject } from 'react';
import { applyDeckPlan, applyTemplateDesign, deckOutline, describeLook, planIsEmpty, type Deck, type Slide } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { aiContext, aiError, askSlideAway } from '@/lib/askAi';
import { notify } from '@/lib/dialog';
import { patched } from './patched';
import { newSlideId } from './useSlideOps';

/** Slides rewritten at the same time. */
const AT_ONCE = 3;

export interface DeckAiRun {
  phase: 'plan' | 'slides';
  done: number;
  total: number;
  /** Slides being rewritten now. */
  working: string[];
}

/**
 * Ask AI on the whole deck (or the slides picked in the filmstrip). Claude plans first; page looks, text styles, order
 * and replaced words apply at once, then each slide with new words is rewritten, a few at a time. The deck as it was is
 * kept as a version, and one Undo takes everything back.
 */
export function useDeckAi({
  deckRef,
  flushSlide,
  flushAll,
  persist,
  remember,
  isAdmin,
}: {
  deckRef: MutableRefObject<Deck | null>;
  flushSlide: MutableRefObject<(() => void) | null>;
  flushAll: () => Promise<void>;
  persist: (change: Deck | ((d: Deck) => Deck)) => void;
  remember: (before: Deck, after: Deck, text: string, note?: string, only?: Set<string>) => void;
  isAdmin: boolean;
}) {
  const [run, setRun] = useState<DeckAiRun | null>(null);
  /** The run going on (0 = none); a stopped run finds another number here and leaves the deck alone. */
  const current = useRef(0);
  const runs = useRef(0);
  /** The deck before the run's first change. */
  const beforeRef = useRef<Deck | null>(null);
  /** Slides the run changed (the person may be editing others meanwhile). */
  const mine = useRef(new Set<string>());

  const finish = useCallback(
    (stoppedEarly: boolean, note?: string) => {
      const before = beforeRef.current;
      const after = deckRef.current;
      beforeRef.current = null;
      if (!before || !after || before === after) return;
      const n = mine.current.size;
      if (!n && before.theme === after.theme && before.client === after.client && before.slides.map((s) => s.id).join() === after.slides.map((s) => s.id).join()) return;
      remember(before, after, `Ask AI ${stoppedEarly ? 'stopped after it ' : ''}changed ${n ? `${n} ${n === 1 ? 'slide' : 'slides'}` : 'the deck'}`, note, new Set(mine.current));
    },
    [deckRef, remember],
  );

  const ask = useCallback(
    async (instruction: string, scope?: string[]) => {
      if (current.current || !deckRef.current) return;
      const id = ++runs.current;
      current.current = id;
      const stopped = () => current.current !== id;
      setRun({ phase: 'plan', done: 0, total: 0, working: [] });
      try {
        await flushAll();
        const start = deckRef.current;
        const plan = await api.editDeck({
          slides: deckOutline(start),
          scope,
          instruction,
          context: { ...aiContext(start), look: describeLook(start) },
        });
        if (stopped()) return;
        if (planIsEmpty(plan)) {
          void notify({ title: 'Nothing changed', message: plan.note || 'Ask AI found nothing to change. Try saying what should be different, e.g. “shorter texts on every slide”.', tone: 'info' });
          return;
        }
        const design = plan.restyle ? await api.templateDesign({ prompt: plan.restyle, current: describeLook(start) }) : null;
        if (stopped()) return;
        // Undo is quick; the version is there for later.
        await api.saveVersion(start.id, `Before Ask AI: ${instruction.slice(0, 60)}`).catch(() => undefined);
        if (stopped()) return;
        flushSlide.current?.();
        beforeRef.current = deckRef.current!;
        let added: { id: string; instruction: string }[] = [];
        persist((d) => {
          const r = applyDeckPlan(design ? applyTemplateDesign(d, design) : d, plan, { patch: patched, newId: newSlideId, scope });
          added = r.added;
          return r.deck;
        });
        const old = new Map(beforeRef.current.slides.map((s) => [s.id, s]));
        mine.current = new Set(deckRef.current!.slides.filter((s) => old.get(s.id) !== s).map((s) => s.id));

        const jobs = [...plan.slides, ...added];
        const failed: string[] = [];
        const notes = plan.note ? [plan.note] : [];
        const working = new Set<string>();
        let done = 0;
        const total = jobs.length;
        const show = () => !stopped() && setRun({ phase: 'slides', done, total, working: [...working] });
        const next = async (): Promise<void> => {
          const job = jobs.shift();
          if (!job || stopped()) return;
          const slide = deckRef.current!.slides.find((s) => s.id === job.id);
          if (slide) {
            working.add(job.id);
            show();
            try {
              const edit = await askSlideAway(deckRef.current!, slide, job.instruction, isAdmin);
              if (!stopped() && !edit.empty) {
                mine.current.add(job.id);
                flushSlide.current?.();
                persist((d) => ({
                  ...d,
                  slides: d.slides.map((s) => {
                    if (s.id !== job.id) return s;
                    const edited: Slide = edit.apply(s);
                    return edit.patch ? patched(d, edited, edit.patch) : edited;
                  }),
                }));
              }
            } catch (e) {
              failed.push(aiError(e));
            }
            working.delete(job.id);
          }
          done++;
          show();
          return next();
        };
        if (total) {
          show();
          await Promise.all(Array.from({ length: Math.min(AT_ONCE, total) }, next));
        }
        if (failed.length) notes.push(`${failed.length} ${failed.length === 1 ? 'slide' : 'slides'} couldn’t be changed: ${failed[0]}`);
        if (!stopped()) finish(false, notes.join(' ') || undefined);
      } catch (e) {
        if (stopped()) return;
        void notify({ title: 'Ask AI couldn’t change the deck', message: aiError(e) });
        finish(true);
      } finally {
        if (!stopped()) {
          current.current = 0;
          setRun(null);
        }
      }
    },
    [deckRef, flushAll, flushSlide, persist, finish, isAdmin],
  );

  /** Stop: slides being rewritten now are left as they are, finished ones stay (Undo takes them back). */
  const stop = useCallback(() => {
    current.current = 0;
    setRun(null);
    finish(true);
  }, [finish]);

  return { run, ask, stop };
}
