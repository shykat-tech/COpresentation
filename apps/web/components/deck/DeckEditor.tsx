'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Download,
  History,
  Loader2,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  Play,
} from 'lucide-react';
import {
  DEFAULT_TRANSITION,
  normalizeDeck,
  sampleDeck,
  slideSteps,
  settingHiding,
  visibleSlides,
  blankSlide,
  stripDecor,
  withDecor,
  type Content,
  type Deck,
  type Slide,
} from '@pm-deck/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { exportDeckHtml } from '@/lib/exportDeck';
import { AddSlideDialog } from './AddSlideDialog';
import { DeckPanel, SlidePanel } from './ControlPanel';
import { cls } from './elements';
import { HistoryDrawer } from './HistoryDrawer';
import { SlideStrip } from './SlideStrip';
import { PresentStage } from './PresentStage';
import { SlideView } from './SlideView';

type Status = 'loading' | 'saved' | 'saving' | 'offline' | 'error';

/** Deck changes are sent this long after the last one. */
const SAVE_DELAY_MS = 600;

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

const newSlideId = (s: Slide) => `${s.id.replace(/-[a-z0-9]{5}$/, '')}-${Math.random().toString(36).slice(2, 7)}`;

export function DeckEditor({ deckId }: { deckId: string }) {
  /** Viewers open, present and download decks; they don't change them. */
  const auth = useAuth();
  const canEdit = auth.can('pm');
  const isAdmin = auth.can('admin');
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [mode, setMode] = useState<'edit' | 'present'>('edit');
  const [preview, setPreview] = useState<{ slides: Slide[]; index: number } | null>(null);
  const previewTimers = useRef<number[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  // Moving to another slide (or leaving) stops a preview.
  useEffect(() => {
    setPreview(null);
    previewTimers.current.forEach(clearTimeout);
  }, [currentId]);
  useEffect(() => () => previewTimers.current.forEach(clearTimeout), []);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  /** The template picker was opened from the + between two slides: the new slide goes at this index. */
  const [addAt, setAddAt] = useState<number | null>(null);

  /** Latest deck, for saves and callbacks that outlive a render. */
  const deckRef = useRef<Deck | null>(null);
  const offline = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Unsent changes exist. */
  const pending = useRef(false);
  /** Saves run one after another, so the server never gets an older deck after a newer one. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  /** Saves the open slide's edits into the deck right away (set by SlideView). */
  const flushSlide = useRef<(() => void) | null>(null);

  // Where a panel would float over the canvas (see globals.css), it starts closed.
  useEffect(() => {
    if (window.innerWidth < 1440) setLeftOpen(false);
    if (window.innerWidth < 1100 && window.innerWidth > 900) setRightOpen(false);
  }, []);

  // ---------- load ----------
  useEffect(() => {
    api
      .getDeck(deckId)
      .then((d) => {
        const n = normalizeDeck(d);
        deckRef.current = n;
        setDeck(n);
        setStatus('saved');
      })
      .catch(() => {
        offline.current = true;
        const n = structuredClone(sampleDeck);
        deckRef.current = n;
        setDeck(n);
        setStatus('offline');
      });
  }, [deckId]);

  // ---------- autosave ----------
  const saveNow = useCallback((): Promise<void> => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (!pending.current || offline.current || !deckRef.current) return queue.current;
    pending.current = false;
    const snapshot = deckRef.current;
    queue.current = queue.current
      .then(() => api.saveDeck(snapshot))
      .then(() => {
        if (!pending.current) {
          setStatus('saved');
          setSavedAt(new Date());
        }
      })
      .catch(() => {
        pending.current = true; // retried with the next change or flush
        setStatus('error');
      });
    return queue.current;
  }, []);

  /** Apply a change to the deck and schedule a save. */
  const persist = useCallback(
    (change: Deck | ((d: Deck) => Deck)) => {
      const cur = deckRef.current;
      if (!cur) return;
      if (!canEdit) return;
      const next = typeof change === 'function' ? change(cur) : change;
      deckRef.current = next;
      setDeck(next);
      if (offline.current) return;
      pending.current = true;
      setStatus('saving');
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(saveNow, SAVE_DELAY_MS);
    },
    [saveNow, canEdit],
  );

  /** Everything typed so far, saved to the server. */
  const flushAll = useCallback(async () => {
    (document.activeElement as HTMLElement | null)?.blur?.(); // ends typing in a text
    flushSlide.current?.();
    await saveNow();
  }, [saveNow]);

  // Warn before closing the tab with unsaved changes; save when the tab is hidden.
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      flushSlide.current?.();
      if (pending.current) {
        saveNow();
        e.preventDefault();
      }
    };
    const onHide = () => document.visibilityState === 'hidden' && flushAll();
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [flushAll, saveNow]);

  const visible = useMemo(() => (deck ? visibleSlides(deck) : []), [deck]);
  const navList: Slide[] = mode === 'present' ? visible : (deck?.slides ?? []);
  const current =
    navList.find((s) => s.id === currentId) ?? (mode === 'present' ? visible[0] : deck?.slides[0]) ?? undefined;
  const index = current ? navList.indexOf(current) : 0;
  const visibleNumber = current ? visible.indexOf(current) + 1 : 0;

  const goTo = useCallback((id: string) => setCurrentId(id), []);
  /** Presenting: click steps revealed on a slide (elements animated "on click"). Other slides start at 0. */
  const [build, setBuild] = useState<{ id: string; n: number } | null>(null);
  const buildStep = build && build.id === current?.id ? build.n : 0;
  const step = useCallback(
    (d: number) => {
      // Presenting: a click first reveals the slide's next step, and back hides the last one.
      if (mode === 'present' && current) {
        const steps = slideSteps(current.content);
        if (d > 0 && buildStep < steps) return setBuild({ id: current.id, n: buildStep + 1 });
        if (d < 0 && buildStep > 0) return setBuild({ id: current.id, n: buildStep - 1 });
      }
      const next = navList[Math.max(0, Math.min(navList.length - 1, index + d))];
      if (!next || next.id === current?.id) return;
      // Going back lands on the previous slide fully revealed.
      setBuild(mode === 'present' && d < 0 ? { id: next.id, n: slideSteps(next.content) } : null);
      goTo(next.id);
    },
    [navList, index, current, goTo, mode, buildStep],
  );

  // ---------- keyboard + swipe ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || historyOpen || adding) return;
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) {
        e.preventDefault();
        step(1);
      } else if (['ArrowLeft', 'PageUp'].includes(e.key)) {
        e.preventDefault();
        step(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, historyOpen, adding]);

  const touch = useRef<number | null>(null);

  // ---------- present mode ----------
  const present = async () => {
    flushSlide.current?.();
    setMode('present');
    if (current?.hidden) setCurrentId(visible[0]?.id ?? null);
    try {
      await document.documentElement.requestFullscreen?.();
    } catch {
      /* fullscreen not allowed: still present in the window */
    }
  };
  const exitPresent = useCallback(() => {
    setMode('edit');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, []);
  useEffect(() => {
    const onFs = () => !document.fullscreenElement && setMode('edit');
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);
  useEffect(() => {
    if (mode !== 'present') return;
    const onEsc = (e: KeyboardEvent) => e.key === 'Escape' && exitPresent();
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [mode, exitPresent]);

  if (!deck || !current) {
    return <div className="loading">Loading deck…</div>;
  }

  // ---------- transition preview (plays on the canvas) ----------
  const previewTransition = () => {
    flushAll();
    const vi = visible.indexOf(current);
    const from = vi > 0 ? visible[vi - 1] : vi === 0 ? visible[1] : visible[visible.length - 1];
    if (!from || from.id === current.id) return;
    const tr = deck.theme.transition ?? DEFAULT_TRANSITION;
    previewTimers.current.forEach(clearTimeout);
    setPreview({ slides: [from, current], index: 0 });
    previewTimers.current = [
      // Give the first slide's scene a moment to start, then play the transition.
      window.setTimeout(() => setPreview((p) => p && { ...p, index: 1 }), 700),
      window.setTimeout(() => setPreview(null), 700 + tr.duration * 1000 + 1200),
    ];
  };

  // ---------- slide changes ----------
  const commit = (slideId: string, content: Content) =>
    persist((d) => ({ ...d, slides: d.slides.map((s) => (s.id === slideId ? { ...s, content } : s)) }));
  const patchSlideById = (id: string, patch: Partial<Slide>) =>
    persist((d) => ({ ...d, slides: d.slides.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
  /** Show or hide a slide in the deck. Showing also turns on the deck setting that keeps it out, if any. */
  const setShown = (id: string, shown: boolean) =>
    persist((d) => {
      const slide = d.slides.find((s) => s.id === id);
      if (!slide) return d;
      const gate = shown ? settingHiding(d, slide) : null;
      return {
        ...d,
        settings: gate ? { ...d.settings, ...gate.show } : d.settings,
        slides: d.slides.map((s) => (s.id === id ? { ...s, hidden: !shown } : s)),
      };
    });
  const patchAll = (patch: Partial<Slide>) =>
    persist((d) => ({ ...d, slides: d.slides.map((s) => ({ ...s, ...patch })) }));

  const insertAfter = (afterId: string, slide: Slide) => {
    flushSlide.current?.();
    persist((d) => {
      const i = d.slides.findIndex((s) => s.id === afterId);
      return { ...d, slides: [...d.slides.slice(0, i + 1), slide, ...d.slides.slice(i + 1)] };
    });
    setCurrentId(slide.id);
  };
  /** Put a new slide at index `at` of deck.slides and open it. */
  const insertAt = (at: number, slide: Slide) => {
    flushSlide.current?.();
    persist((d) => ({ ...d, slides: [...d.slides.slice(0, at), slide, ...d.slides.slice(at)] }));
    setCurrentId(slide.id);
  };
  const duplicateSlide = (id: string) => {
    flushSlide.current?.();
    const src = deckRef.current?.slides.find((s) => s.id === id);
    if (src) insertAfter(id, { ...structuredClone(src), id: newSlideId(src), label: `${src.label} (copy)` });
  };
  const deleteSlide = (id: string) => {
    const s = deckRef.current?.slides.find((x) => x.id === id);
    if (!s || deckRef.current!.slides.length < 2) return;
    if (!window.confirm(`Delete the slide “${s.label}”? You can bring it back from Version history.`)) return;
    flushSlide.current?.(); // before reading the deck, so the open slide's last edits are in it
    const d = deckRef.current!;
    const i = d.slides.findIndex((x) => x.id === id);
    const rest = d.slides.filter((x) => x.id !== id);
    persist({ ...d, slides: rest });
    if (id === current.id) setCurrentId(rest[Math.min(i, rest.length - 1)].id);
  };
  const moveSlide = (from: number, to: number) => {
    flushSlide.current?.();
    persist((d) => {
      const slides = [...d.slides];
      const [s] = slides.splice(from, 1);
      slides.splice(Math.max(0, Math.min(slides.length, to)), 0, s);
      return { ...d, slides };
    });
  };

  const download = async () => {
    await flushAll();
    setExporting(true);
    setExportNote(null);
    try {
      const out = await exportDeckHtml(deckRef.current ?? deck);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(out.blob);
      a.download = out.fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      const mb = (out.blob.size / 1048576).toFixed(1);
      setExportNote(
        out.missed.length
          ? `Downloaded ${out.fileName} (${out.slides} slides, ${mb} MB). ${out.missed.length} image(s) could not be packed in and need internet to show.`
          : `Downloaded ${out.fileName} (${out.slides} slides, ${mb} MB). It opens offline in any browser.`,
      );
    } catch (err) {
      setExportNote(`Download failed: ${(err as Error).message}`);
    } finally {
      setExporting(false);
    }
  };

  const stage = (
    <div
      className="stage"
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touch.current === null || isTyping(e.target)) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1);
        touch.current = null;
      }}
    >
      {preview ? (
        <PresentStage deck={deck} slides={preview.slides} index={preview.index} goTo={() => {}} />
      ) : (
        <SlideView
          key={current.id}
          deck={deck}
          slide={current}
          visible={visible}
          editable={mode === 'edit' && canEdit}
          number={visibleNumber || index + 1}
          onCommit={commit}
          onPending={() => !offline.current && setStatus('saving')}
          flushRef={flushSlide}
          goTo={goTo}
          isAdmin={isAdmin}
          onApplyDeck={(fn) =>
            // With each slide's template decorations, so a style reaches its labels and footer too.
            persist((d) => ({
              ...d,
              slides: d.slides.map((sl) => ({
                ...sl,
                content: stripDecor(fn(withDecor(sl.content, sl.block)), sl.block),
              })),
            }))
          }
          onScene={(scene) => patchSlideById(current.id, { scene })}
        />
      )}
    </div>
  );

  if (mode === 'present') {
    return (
      <div
        className="present"
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touch.current === null) return;
          const dx = e.changedTouches[0].clientX - touch.current;
          if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1);
          touch.current = null;
        }}
      >
        <PresentStage
          deck={deck}
          slides={visible}
          index={Math.max(0, visible.indexOf(current))}
          step={buildStep}
          goTo={goTo}
        />
        <div className="present-controls">
          <button type="button" onClick={() => step(-1)} aria-label="Previous slide">
            <ChevronLeft size={18} />
          </button>
          <span>
            {index + 1} / {navList.length}
          </span>
          <button type="button" onClick={() => step(1)} aria-label="Next slide">
            <ChevronRight size={18} />
          </button>
          <button type="button" onClick={exitPresent} aria-label="Exit presentation">
            <Minimize2 size={16} />
          </button>
        </div>
      </div>
    );
  }

  const saveState =
    status === 'saving' ? (
      <span className="save-state is-saving">
        <Loader2 size={13} className="spin" /> Saving…
      </span>
    ) : status === 'error' ? (
      <button type="button" className="save-state is-error" onClick={() => flushAll()} title="Try saving again">
        <AlertCircle size={13} /> Not saved · Retry
      </button>
    ) : status === 'offline' ? (
      <span className="save-state is-offline" title="The API is offline: changes stay in this tab">
        <CloudOff size={13} /> Offline
      </span>
    ) : (
      <span
        className="save-state"
        title={savedAt ? `Last saved at ${savedAt.toLocaleTimeString()}` : 'All changes saved'}
      >
        <Check size={13} /> Saved
      </span>
    );

  return (
    <div className={cls('editor', canEdit && leftOpen && 'has-left', canEdit && rightOpen && 'has-right')}>
      <header className="topbar">
        <div className="topbar-start">
          <Link href="/" className="icon-btn" aria-label="All decks" title="All decks">
            <ArrowLeft size={18} />
          </Link>
          {canEdit && (
            <button
              type="button"
              className={cls('icon-btn', leftOpen && 'on')}
              onClick={() => setLeftOpen((o) => !o)}
              aria-pressed={leftOpen}
              title={leftOpen ? 'Hide deck settings' : 'Show deck settings'}
            >
              <PanelLeft size={18} />
            </button>
          )}
          <div className="topbar-title">
            <strong title={deck.title}>{deck.title}</strong>
            <span>
              {deck.createdVia === 'mcp' ? `Generated by ${deck.createdBy} via Claude` : `Created by ${deck.createdBy}`}
            </span>
          </div>
          {canEdit ? saveState : <span className="save-state">View only</span>}
        </div>
        <div className="topbar-actions">
          {canEdit && (
            <button type="button" className="bar-btn" onClick={() => setHistoryOpen(true)} title="Version history">
              <History size={16} /> <span>History</span>
            </button>
          )}
          <button
            type="button"
            className="bar-btn"
            onClick={download}
            disabled={exporting}
            title="One HTML file the client can open offline"
          >
            {exporting ? <Loader2 size={16} className="spin" /> : <Download size={16} />}{' '}
            <span>{exporting ? 'Packing…' : 'Download'}</span>
          </button>
          {canEdit && (
            <button
              type="button"
              className={cls('icon-btn', rightOpen && 'on')}
              onClick={() => setRightOpen((o) => !o)}
              aria-pressed={rightOpen}
              title={rightOpen ? 'Hide slide settings' : 'Show slide settings'}
            >
              <PanelRight size={18} />
            </button>
          )}
          <button type="button" className="present-btn" onClick={present}>
            <Play size={15} /> Present
          </button>
        </div>
      </header>

      {exportNote && (
        <div className="export-note" role="status">
          <span>{exportNote}</span>
          <button type="button" className="icon-btn" onClick={() => setExportNote(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      <main className="workspace">
        {canEdit && leftOpen && <DeckPanel deck={deck} onDeck={persist} onGoTo={goTo} onPreview={previewTransition} />}
        <div className="stage-col">
          <div className="stage-frame">{stage}</div>
          <div className="stage-nav">
            <button type="button" className="icon-btn" onClick={() => step(-1)} aria-label="Previous slide">
              <ChevronLeft size={18} />
            </button>
            <span>
              {index + 1} / {navList.length}
            </span>
            <button type="button" className="icon-btn" onClick={() => step(1)} aria-label="Next slide">
              <ChevronRight size={18} />
            </button>
            <button type="button" className="icon-btn" onClick={present} aria-label="Present full screen">
              <Maximize2 size={16} />
            </button>
          </div>
          <SlideStrip
            deck={deck}
            visible={visible}
            currentId={current.id}
            onSelect={goTo}
            onMove={moveSlide}
            onDuplicate={duplicateSlide}
            onSetShown={setShown}
            onDelete={deleteSlide}
            onAdd={() => {
              setAddAt(null);
              setAdding(true);
            }}
            onPaste={(after, copied) => {
              // A copy: its own id; not tied to a works-library entry (switching that work off must not remove it).
              const { workId: _w, ...rest } = copied;
              insertAt(after + 1, {
                ...rest,
                id: `${copied.block}-${Math.random().toString(36).slice(2, 8)}`,
                hidden: false,
              });
            }}
            onInsert={(at, kind) => {
              if (kind === 'blank') insertAt(at, blankSlide());
              else {
                setAddAt(at);
                setAdding(true);
              }
            }}
            readOnly={!canEdit}
          />
        </div>
        {canEdit && rightOpen && (
          <SlidePanel
            onPreview={previewTransition}
            deck={deck}
            slide={current}
            number={index + 1}
            total={deck.slides.length}
            shown={visible.includes(current)}
            onSetShown={(shown) => setShown(current.id, shown)}
            onSlide={(patch) => patchSlideById(current.id, patch)}
            onSettings={(patch) => persist((d) => ({ ...d, settings: { ...d.settings, ...patch } }))}
            onAllSlides={patchAll}
            onDeck={persist}
            onDuplicate={() => duplicateSlide(current.id)}
            onDelete={() => deleteSlide(current.id)}
          />
        )}
      </main>

      {adding && (
        <AddSlideDialog
          deck={deck}
          visible={visible}
          onClose={() => setAdding(false)}
          onPick={(slide) => {
            setAdding(false);
            if (addAt !== null) insertAt(addAt, slide);
            else insertAfter(current.id, slide);
          }}
        />
      )}
      {historyOpen && (
        <HistoryDrawer
          deck={deck}
          onClose={() => setHistoryOpen(false)}
          beforeChange={flushAll}
          onRestored={(restored) => {
            deckRef.current = restored;
            pending.current = false;
            setDeck(restored);
            setStatus('saved');
            setSavedAt(new Date());
          }}
        />
      )}
    </div>
  );
}
