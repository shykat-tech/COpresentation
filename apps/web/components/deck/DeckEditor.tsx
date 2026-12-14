'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  EyeOff,
  Loader2,
  Maximize2,
  Minimize2,
  PanelRight,
  Pencil,
  Play,
} from 'lucide-react';
import { normalizeDeck, sampleDeck, visibleSlides, type Content, type Deck, type Slide } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { exportDeckHtml } from '@/lib/exportDeck';
import { ControlPanel } from './ControlPanel';
import { cls } from './elements';
import { SlideView } from './SlideView';

type Status = 'loading' | 'saved' | 'saving' | 'offline' | 'error';

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

export function DeckEditor({ deckId }: { deckId: string }) {
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [mode, setMode] = useState<'edit' | 'present'>('edit');
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [panel, setPanel] = useState(true);
  const [tab, setTab] = useState<'deck' | 'slide'>('deck');
  const dirtyRef = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const offline = useRef(false);

  // ---------- load ----------
  useEffect(() => {
    api
      .getDeck(deckId)
      .then((d) => {
        setDeck(normalizeDeck(d));
        setStatus('saved');
      })
      .catch(() => {
        offline.current = true;
        setDeck(structuredClone(sampleDeck));
        setStatus('offline');
      });
  }, [deckId]);

  // ---------- persist (debounced) ----------
  const persist = useCallback((next: Deck) => {
    setDeck(next);
    if (offline.current) return;
    setStatus('saving');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      api
        .saveDeck(next)
        .then(() => setStatus('saved'))
        .catch(() => setStatus('error'));
    }, 500);
  }, []);

  const visible = useMemo(() => (deck ? visibleSlides(deck) : []), [deck]);
  const navList: Slide[] = mode === 'present' ? visible : deck?.slides ?? [];
  const current =
    navList.find((s) => s.id === currentId) ?? (mode === 'present' ? visible[0] : deck?.slides[0]) ?? undefined;
  const index = current ? navList.indexOf(current) : 0;
  const visibleNumber = current ? visible.indexOf(current) + 1 : 0;

  const goTo = useCallback(
    (id: string) => {
      if (dirtyRef.current && !window.confirm('Discard unsaved changes on this slide?')) return;
      dirtyRef.current = false;
      setCurrentId(id);
    },
    [],
  );
  const step = useCallback(
    (d: number) => {
      const next = navList[Math.max(0, Math.min(navList.length - 1, index + d))];
      if (next && next.id !== current?.id) goTo(next.id);
    },
    [navList, index, current, goTo],
  );

  // ---------- keyboard + swipe ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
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
  }, [step]);

  const touch = useRef<number | null>(null);

  // ---------- present mode ----------
  const present = async () => {
    if (dirtyRef.current && !window.confirm('Discard unsaved changes on this slide?')) return;
    dirtyRef.current = false;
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

  const commit = (slideId: string, content: Content) => {
    dirtyRef.current = false;
    persist({ ...deck, slides: deck.slides.map((s) => (s.id === slideId ? { ...s, content } : s)) });
  };
  const patchSlide = (patch: Partial<Slide>) =>
    persist({ ...deck, slides: deck.slides.map((s) => (s.id === current.id ? { ...s, ...patch } : s)) });
  const patchAll = (patch: Partial<Slide>) => persist({ ...deck, slides: deck.slides.map((s) => ({ ...s, ...patch })) });
  const duplicateSlide = () => {
    if (dirtyRef.current && !window.confirm('Duplicate without your unsaved changes on this slide?')) return;
    dirtyRef.current = false;
    const copy: Slide = { ...structuredClone(current), id: `${current.id}-${Math.random().toString(36).slice(2, 7)}`, label: `${current.label} (copy)` };
    const i = deck.slides.findIndex((s) => s.id === current.id);
    persist({ ...deck, slides: [...deck.slides.slice(0, i + 1), copy, ...deck.slides.slice(i + 1)] });
    setCurrentId(copy.id);
  };
  const deleteSlide = () => {
    if (deck.slides.length < 2 || !window.confirm(`Delete the slide “${current.label}”? Hiding it keeps it for later.`)) return;
    dirtyRef.current = false;
    const i = deck.slides.findIndex((s) => s.id === current.id);
    const slides = deck.slides.filter((s) => s.id !== current.id);
    persist({ ...deck, slides });
    setCurrentId(slides[Math.min(i, slides.length - 1)].id);
  };

  const download = async () => {
    if (dirtyRef.current && !window.confirm('This slide has unsaved changes. Download without them?')) return;
    setExporting(true);
    setExportNote(null);
    try {
      const out = await exportDeckHtml(deck);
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

  const statusText: Record<Status, string> = {
    loading: 'Loading…',
    saved: 'All changes saved',
    saving: 'Saving…',
    offline: 'API offline: changes stay in this tab',
    error: 'Could not save. Is the API running?',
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
      <SlideView
        key={current.id}
        deck={deck}
        slide={current}
        visible={visible}
        editable={mode === 'edit'}
        number={visibleNumber || index + 1}
        onCommit={commit}
        onDirtyChange={(d) => (dirtyRef.current = d)}
        goTo={goTo}
      />
    </div>
  );

  if (mode === 'present') {
    return (
      <div className="present">
        {stage}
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

  return (
    <div className={cls('editor', panel && 'with-panel')}>
      <header className="topbar">
        <Link href="/" className="icon-btn" aria-label="All decks">
          <ArrowLeft size={18} />
        </Link>
        <div className="topbar-title">
          <strong>{deck.title}</strong>
          <span>
            {deck.createdVia === 'mcp' ? `Generated by ${deck.createdBy} via Claude` : `Created by ${deck.createdBy}`}
            {' · '}
            <span className={cls('status', `status-${status}`)}>{statusText[status]}</span>
          </span>
        </div>
        <div className="topbar-actions">
          <span className="mode-pill">
            <Pencil size={14} /> Editing
          </span>
          <button type="button" className={cls('icon-btn', panel && 'on')} onClick={() => setPanel((p) => !p)} aria-label="Toggle controls">
            <PanelRight size={18} />
          </button>
          <button type="button" className="tool-btn" onClick={download} disabled={exporting} title="One HTML file the client can open offline">
            {exporting ? <Loader2 size={15} className="spin" /> : <Download size={15} />} {exporting ? 'Packing…' : 'Download for client'}
          </button>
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
        <div className="stage-col">
          <div className="stage-frame">{stage}</div>
          <nav className="rail" aria-label="Slides">
            {deck.slides.map((s) => {
              const shown = visible.includes(s);
              return (
                <button
                  key={s.id}
                  type="button"
                  className={cls('rail-item', s.id === current.id && 'on', !shown && 'off')}
                  onClick={() => goTo(s.id)}
                  title={shown ? s.label : `${s.label} (not shown)`}
                >
                  <span className="rail-num">{shown ? visible.indexOf(s) + 1 : <EyeOff size={11} />}</span>
                  <span className="rail-label">{s.label}</span>
                  {s.service && s.service !== 'core' && <span className={cls('rail-tag', s.service)}>{s.service}</span>}
                </button>
              );
            })}
          </nav>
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
        </div>
        {panel && (
          <ControlPanel deck={deck} slide={current} tab={tab} onTab={setTab} onDeck={persist} onSlide={patchSlide} onAllSlides={patchAll} onDuplicate={duplicateSlide} onDelete={deleteSlide} onGoTo={goTo} />
        )}
      </main>
    </div>
  );
}
