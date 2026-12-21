'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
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
  PanelRight,
  Play,
  Presentation,
  Search,
  Keyboard,
  ZoomIn,
  MessageSquare,
  Share2,
  ZoomOut,
  StickyNote,
  MoreHorizontal,
  Sun,
  Moon,
  FileText,
  Settings2,
} from 'lucide-react';
import {
  DEFAULT_TRANSITION,
  mergeDecks,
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
import { SlidePanel } from './ControlPanel';
import { DeckRail } from './DeckRail';
import type { ArtSelection } from './LineArtPanel';
import { StageAmbient } from './StageAmbient';
import { SETTINGS, SettingsSearch, type SearchItem, type SettingPlace } from './SettingsSearch';
import type { DeckTab } from './ControlPanel';
import { cls } from './elements';
import { useTheme } from '@/lib/theme';
import { ThemeSwitch } from '@/components/app/ThemeToggle';
import { HistoryDrawer } from './HistoryDrawer';
import { SlideStrip } from './SlideStrip';
import { PresentStage } from './PresentStage';
import { PresenterView, openPresenterWindow } from './PresenterView';
import { FindReplace } from './FindReplace';
import { ShortcutsSheet } from './ShortcutsSheet';
import { PrintDeck } from './PrintDeck';
import { CommentLayer, CommentsPanel, PresenceAvatars, ReviewControl, SamePlaceNote, ShareDialog, useComments, useDeckLive } from './Collab';
import { openPopup } from '@/lib/popup';
import { SlideView } from './SlideView';
import { PhoneDeck } from './PhoneDeck';
import { confirmDialog } from '@/lib/dialog';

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
  /** Phones get the slides as previews to check and present (PhoneDeck): the canvas needs ≥ 720px. */
  const phone = usePhone();
  /** The presenter view's window, while presenting with it. */
  const [presenterWin, setPresenterWin] = useState<Window | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [printWin, setPrintWin] = useState<Window | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [theme, setTheme] = useTheme();
  const [gridOpen, setGridOpen] = useState(false);
  const [commentsOn, setCommentsOn] = useState(false);
  const [activeComment, setActiveComment] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const comments = useComments(deckId, commentsOn);
  const openComments = (comments.items ?? []).filter((c) => !c.parentId && !c.resolved).length;
  /** Canvas zoom: 1 = the slide fits the canvas. */
  const [zoom, setZoom] = useState(1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  /** Zooms around a point of the canvas (client px; default its center), keeping that point still. */
  const zoomTo = useCallback((z: number, at?: { x: number; y: number }) => {
    const el = scrollRef.current;
    setZoom((old) => {
      const next = Math.round(Math.min(4, Math.max(0.5, z)) * 100) / 100;
      if (el && next !== old) {
        const r = el.getBoundingClientRect();
        const px = (at?.x ?? r.left + r.width / 2) - r.left;
        const py = (at?.y ?? r.top + r.height / 2) - r.top;
        const k = next / old;
        const sx = (el.scrollLeft + px) * k - px;
        const sy = (el.scrollTop + py) * k - py;
        requestAnimationFrame(() => el.scrollTo(sx, sy));
      }
      return next;
    });
  }, []);
  // Ctrl + wheel / pinch zooms the canvas (not the page).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(zoomRef.current * Math.exp(-e.deltaY * 0.0025), { x: e.clientX, y: e.clientY });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  const [preview, setPreview] = useState<{ slides: Slide[]; index: number } | null>(null);
  const previewTimers = useRef<number[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  // Moving to another slide (or leaving) stops a preview.
  useEffect(() => {
    setZoom(1);
    setPreview(null);
    previewTimers.current.forEach(clearTimeout);
  }, [currentId]);
  useEffect(() => () => previewTimers.current.forEach(clearTimeout), []);
  /** The deck drawer open beside the rail (null = closed); remembered in the browser. */
  const [deckTab, setDeckTabState] = useState<DeckTab | null>(null);
  const setDeckTab = useCallback((t: DeckTab | null) => {
    setDeckTabState(t);
    try {
      localStorage.setItem('co-deck-tab', t ?? '');
    } catch {}
  }, []);
  const [searchOpen, setSearchOpen] = useState(false);
  const [dlMenu, setDlMenu] = useState(false);
  const [rightOpen, setRightOpen] = useState(true);
  // Below 1100px the slide panel floats over the canvas: start with it closed there (the top bar opens it).
  useEffect(() => {
    if (window.matchMedia('(max-width: 1099px)').matches) setRightOpen(false);
  }, []);
  /** The line drawing selected on the canvas (its options show in the right panel). */
  const [artSel, setArtSel] = useState<ArtSelection | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  /**
   * Bring a setting to the front: open its deck drawer tab (or the slide inspector), scroll it into view and
   * flash it; `focus` = put the keyboard on its control too (settings search), not when it follows a click.
   */
  const reveal = useCallback(
    (place: SettingPlace, focus = true) => {
      if ('deck' in place) setDeckTab(place.deck);
      else {
        setCommentsOn(false);
        setRightOpen(true);
      }
      if (!place.setting) return;
      let tries = 0;
      const find = () => {
        const root = document.querySelector('deck' in place ? '.deck-drawer' : '.inspector');
        const el = root?.querySelector<HTMLElement>(`[data-setting="${place.setting}"]`);
        if (!el) {
          if (tries++ < 12) requestAnimationFrame(find);
          return;
        }
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el.classList.remove('is-found');
        void el.offsetWidth;
        el.classList.add('is-found');
        window.setTimeout(() => el.classList.remove('is-found'), 1600);
        if (focus) {
          const ctl = el.matches('input, select, button')
            ? el
            : (el.querySelector<HTMLElement>('input[type="range"], select, input:not([type="number"])') ??
              el.querySelector<HTMLElement>('button'));
          ctl?.focus({ preventScroll: true });
        }
      };
      requestAnimationFrame(find);
    },
    [setDeckTab],
  );
  // Selecting a line drawing opens its options in the right panel.
  const artPath = artSel?.path ?? null;
  useEffect(() => {
    if (artPath) reveal({ slide: true, setting: 'line-art' }, false);
  }, [artPath, reveal]);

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
  /** The deck as last agreed with the server (loaded, saved, or pulled from a teammate): the base of a merge. */
  const baseRef = useRef<Deck | null>(null);
  /** A teammate saved since we last synced: merge their deck in before our next save. */
  const remoteNewer = useRef(false);
  const announceRef = useRef<() => void>(() => {});
  const statusRef = useRef<Status>('loading');
  statusRef.current = status;
  /** Saves the open slide's edits into the deck right away (set by SlideView). */
  const flushSlide = useRef<(() => void) | null>(null);

  // Where a panel would float over the canvas (see globals.css), it starts closed.
  useEffect(() => {
    if (window.innerWidth < 1100 && window.innerWidth > 900) setRightOpen(false);
    try {
      const t = localStorage.getItem('co-deck-tab');
      if (t) setDeckTabState(t as DeckTab);
    } catch {}
  }, []);

  // ---------- load ----------
  useEffect(() => {
    api
      .getDeck(deckId)
      .then((d) => {
        const n = normalizeDeck(d);
        deckRef.current = n;
        baseRef.current = n;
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
    queue.current = queue.current
      .then(async () => {
        let snapshot = deckRef.current!;
        // A teammate saved meanwhile: keep their changes to slides we didn't touch.
        if (remoteNewer.current && baseRef.current) {
          remoteNewer.current = false;
          const theirs = normalizeDeck(await api.getDeck(deckId));
          snapshot = mergeDecks(baseRef.current, snapshot, theirs);
          deckRef.current = snapshot;
          setDeck(snapshot);
        }
        await api.saveDeck(snapshot);
        baseRef.current = snapshot;
        announceRef.current();
      })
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

  // ---------- live editing ----------
  const pullRemote = useCallback(async () => {
    const idle = () => !pending.current && statusRef.current !== 'saving';
    if (!idle()) {
      remoteNewer.current = true;
      return;
    }
    try {
      const theirs = normalizeDeck(await api.getDeck(deckId));
      // Started editing while it loaded: merge at the next save instead.
      if (!idle()) {
        remoteNewer.current = true;
        return;
      }
      remoteNewer.current = false;
      deckRef.current = theirs;
      baseRef.current = theirs;
      setDeck(theirs);
    } catch {
      remoteNewer.current = true;
    }
  }, [deckId]);
  const live = useDeckLive({
    deckId,
    me: auth.me,
    slideId: mode === 'edit' ? currentId ?? deck?.slides[0]?.id : undefined,
    onRemoteSave: () => void pullRemote(),
  });
  announceRef.current = live.announceSave;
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
      const mod = e.metaKey || e.ctrlKey;
      if (mod && !e.shiftKey && !e.altKey && e.code === 'KeyK' && mode === 'edit') {
        e.preventDefault();
        setSearchOpen((o) => !o);
        return;
      }
      if (mod && e.shiftKey && e.code === 'KeyF' && mode === 'edit') {
        e.preventDefault();
        setFindOpen(true);
        return;
      }
      if (mod && mode === 'edit' && !e.altKey && ['Equal', 'NumpadAdd', 'Minus', 'NumpadSubtract', 'Digit0', 'Numpad0'].includes(e.code)) {
        e.preventDefault();
        if (e.code === 'Digit0' || e.code === 'Numpad0') setZoom(1);
        else zoomTo((zoomRef.current ?? 1) * (e.code === 'Equal' || e.code === 'NumpadAdd' ? 1.25 : 0.8));
        return;
      }
      if (isTyping(e.target) || historyOpen || adding) return;
      if (e.key === '?' && mode === 'edit') {
        e.preventDefault();
        setKeysOpen((o) => !o);
        return;
      }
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
  }, [step, historyOpen, adding, mode]);

  const touch = useRef<number | null>(null);

  // ---------- present mode ----------
  const present = async (withPresenter = false) => {
    flushSlide.current?.();
    if (withPresenter) {
      const w = openPresenterWindow();
      if (w) setPresenterWin(w);
      else setExportNote('The browser blocked the presenter window. Allow pop-ups for this site and try again.');
    }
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
    setPresenterWin((w) => {
      if (w && !w.closed) w.close();
      return null;
    });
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

  const closePresenter = useCallback(() => setPresenterWin(null), []);
  const closePrint = useCallback(() => {
    setPrintWin((w) => {
      if (w && !w.closed) w.close();
      return null;
    });
  }, []);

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
  const deleteSlide = async (id: string) => {
    const s = deckRef.current?.slides.find((x) => x.id === id);
    if (!s || deckRef.current!.slides.length < 2) return;
    if (!(await confirmDialog({ title: `Delete the slide “${s.label}”?`, message: 'You can bring it back from Version history.', confirmLabel: 'Delete slide' }))) return;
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

  /** PDF: a print window with every shown slide (the browser's "Save as PDF"). */
  const downloadPdf = async () => {
    const w = openPopup('copresentation-print', 'popup,width=1340,height=860');
    if (!w) return setExportNote('The browser blocked the PDF window. Allow pop-ups for this site and try again.');
    await flushAll();
    setPrintWin(w);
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
          onArtSelect={setArtSel}
          onShowArt={() => reveal({ slide: true, setting: 'line-art' }, false)}
          onBackgroundSelect={() => reveal({ slide: true, setting: 'scene' }, false)}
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
        {presenterWin && (
          <PresenterView
            win={presenterWin}
            deck={deck}
            slides={visible}
            index={Math.max(0, visible.indexOf(current))}
            step={buildStep}
            onStep={step}
            onClose={closePresenter}
          />
        )}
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
          {!presenterWin && (
            <button
              type="button"
              onClick={() => {
                const w = openPresenterWindow();
                if (w) setPresenterWin(w);
              }}
              aria-label="Open presenter view"
              title="Presenter view: notes, next slide and timer in a second window"
            >
              <Presentation size={16} />
            </button>
          )}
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

  if (phone) {
    return (
      <>
        <PhoneDeck
          deck={deck}
          slides={visible}
          saveState={canEdit ? saveState : undefined}
          onPresent={(id) => {
            if (id) setCurrentId(id);
            void present();
          }}
          onShare={() => setShareOpen(true)}
        />
        {shareOpen && <ShareDialog deck={deck} readOnly={!canEdit} onClose={() => setShareOpen(false)} />}
      </>
    );
  }

  return (
    <div
      className={cls(
        'editor',
        ((canEdit && rightOpen) || commentsOn) && 'has-right',
        canEdit && 'has-rail',
        canEdit && deckTab && 'has-drawer',
        commentsOn && 'is-commenting',
      )}
    >
      {mode === 'edit' && current && <StageAmbient deck={deck} slide={current} />}
      {exportNote && (
        <div className="export-note" role="status">
          <span>{exportNote}</span>
          <button type="button" className="icon-btn" onClick={() => setExportNote(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      <main className="workspace">
        {canEdit && (
          <DeckRail
            deck={deck}
            tab={deckTab}
            onTab={setDeckTab}
            onDeck={persist}
            onGoTo={goTo}
            onPreview={previewTransition}
          />
        )}
        <div className="stage-col">
          <header className="topbar">
            <div className="topbar-start">
              <Link href="/" className="icon-btn" aria-label="All decks" title="All decks">
                <ArrowLeft size={18} />
              </Link>
              
              <div className="topbar-title">
                <DeckTitle
                  title={deck.title}
                  editable={canEdit}
                  onRename={(title) => persist((d) => ({ ...d, title }))}
                />
                <span>
                  {deck.createdVia === 'mcp' ? `Generated by ${deck.createdBy} via Claude` : `Created by ${deck.createdBy}`}
                </span>
              </div>
              {canEdit ? saveState : <span className="save-state">View only</span>}
              <PresenceAvatars peers={live.peers} slides={deck.slides} onGoTo={goTo} />
              <ReviewControl
                review={deck.settings.review}
                me={auth.me}
                readOnly={!canEdit}
                onChange={(review) => persist((d) => ({ ...d, settings: { ...d.settings, review } }))}
              />
            </div>
            <div className="topbar-actions">
              {mode === 'edit' && (
                <button type="button" className="search-pill" onClick={() => setSearchOpen(true)} title="Search settings and actions (Ctrl+K)">
                  <Search size={14} />
                  <span>Search settings</span>
                  <kbd>Ctrl K</kbd>
                </button>
              )}
              <div className="dl-menu">
                <button
                  type="button"
                  className={cls('icon-btn', dlMenu && 'on')}
                  onClick={() => setDlMenu((o) => !o)}
                  disabled={exporting}
                  aria-expanded={dlMenu}
                  title="Download for the client: HTML or PDF"
                  aria-label="Download"
                >
                  {exporting ? <Loader2 size={17} className="spin" /> : <Download size={17} />}
                </button>
                {dlMenu && (
                  <>
                    <div className="dl-scrim" onPointerDown={() => setDlMenu(false)} />
                    <div className="menu top-menu" role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setDlMenu(false);
                          void download();
                        }}
                      >
                        <Download size={15} />
                        <span className="ctx-label">Interactive HTML</span>
                        <kbd>offline file</kbd>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setDlMenu(false);
                          void downloadPdf();
                        }}
                      >
                        <FileText size={15} />
                        <span className="ctx-label">PDF</span>
                        <kbd>print / email</kbd>
                      </button>
                    </div>
                  </>
                )}
              </div>
              {canEdit && (
                <button type="button" className="icon-btn" onClick={() => setHistoryOpen(true)} title="Version history" aria-label="Version history">
                  <History size={17} />
                </button>
              )}
              <button
                type="button"
                className={cls('icon-btn cmt-btn', commentsOn && 'on')}
                onClick={() => setCommentsOn((o) => !o)}
                title="Comments: pin notes on slides, @mention teammates"
                aria-label="Comments"
                aria-pressed={commentsOn}
              >
                <MessageSquare size={17} />
                {openComments > 0 && <span className="cmt-count">{openComments}</span>}
              </button>
              <button
                type="button"
                className="icon-btn editor-theme-btn"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                title={`Editor: switch to ${theme === 'dark' ? 'light' : 'dark'} mode (the slides keep their own theme)`}
                aria-label={`Switch the editor to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              >
                {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
              </button>
              <div className="dl-menu">
                <button
                  type="button"
                  className={cls('icon-btn', moreOpen && 'on')}
                  onClick={() => setMoreOpen((o) => !o)}
                  aria-expanded={moreOpen}
                  aria-haspopup="menu"
                  title="More: presenter view, find, shortcuts, appearance"
                  aria-label="More"
                >
                  {exporting ? <Loader2 size={17} className="spin" /> : <MoreHorizontal size={18} />}
                </button>
                {moreOpen && (
                  <>
                    <div className="dl-scrim" onPointerDown={() => setMoreOpen(false)} />
                    <div className="menu top-menu" role="menu">
                      {(
                        [
                          ['Presenter view', <Presentation key="i" size={15} />, () => present(true), undefined],
                          ['Find and replace', <Search key="i" size={15} />, () => setFindOpen(true), 'Ctrl+Shift+F'],
                          'sep',
                          ['Keyboard shortcuts', <Keyboard key="i" size={15} />, () => setKeysOpen(true), '?'],
                        ] as const
                      ).map((it, i) =>
                        it === 'sep' ? (
                          <hr key={`s${i}`} />
                        ) : (
                          <button
                            key={it[0]}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMoreOpen(false);
                              void it[2]();
                            }}
                          >
                            {it[1]}
                            <span className="ctx-label">{it[0]}</span>
                            {it[3] && <kbd>{it[3]}</kbd>}
                          </button>
                        ),
                      )}
                      <hr />
                      <div className="top-menu-row">
                        <span>Appearance</span>
                        <ThemeSwitch compact />
                      </div>
                    </div>
                  </>
                )}
              </div>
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
              <button type="button" className="bar-btn" onClick={() => setShareOpen(true)} title="Share a link with the client and see who watched">
                <Share2 size={16} /> <span>Share</span>
              </button>
              <button type="button" className="present-btn" onClick={() => present()}>
                <Play size={15} /> Present
              </button>
            </div>
          </header>
          <div className={cls('stage-frame', zoom !== 1 && 'is-zoomed')} style={{ '--zoom': zoom } as CSSProperties}>
            <div className="stage-scroll" ref={scrollRef}>
              {stage}
            </div>
            <SamePlaceNote peers={live.peers} slideId={current?.id} />
            <div className="zoom-ctl" role="group" aria-label="Zoom">
              <button type="button" onClick={() => zoomTo(zoom * 0.8)} disabled={zoom <= 0.5} aria-label="Zoom out" title="Zoom out (Ctrl −)">
                <ZoomOut size={15} />
              </button>
              <button type="button" className="zoom-val" onClick={() => setZoom(1)} title="Fit the slide (Ctrl 0)">
                {zoom === 1 ? 'Fit' : `${Math.round(zoom * 100)}%`}
              </button>
              <button type="button" onClick={() => zoomTo(zoom * 1.25)} disabled={zoom >= 4} aria-label="Zoom in" title="Zoom in (Ctrl +)">
                <ZoomIn size={15} />
              </button>
            </div>
          </div>
          <SpeakerNotes
            key={current.id}
            notes={current.notes ?? ''}
            open={notesOpen}
            onOpen={setNotesOpen}
            readOnly={!canEdit}
            onChange={(notes) => patchSlideById(current.id, { notes: notes || undefined })}
          />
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
            <button type="button" className="icon-btn" onClick={() => present()} aria-label="Present full screen">
              <Maximize2 size={16} />
            </button>
          </div>
          <SlideStrip
            deck={deck}
            visible={visible}
            currentId={current.id}
            onSelect={(id) => {
              goTo(id);
              setGridOpen(false);
            }}
            grid={gridOpen}
            onToggleGrid={() => setGridOpen((g) => !g)}
            onSection={(id, name) => patchSlideById(id, { section: name })}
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
        {commentsOn && (
          <CommentsPanel
            deck={deck}
            slide={current}
            state={comments}
            me={auth.me}
            active={activeComment}
            onActive={setActiveComment}
            onGoTo={goTo}
            onClose={() => setCommentsOn(false)}
          />
        )}
        {commentsOn && <CommentLayer slide={current} state={comments} active={activeComment} onActive={setActiveComment} />}
        {!commentsOn && canEdit && rightOpen && (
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
            onClose={() => setRightOpen(false)}
            art={artSel}
          />
        )}
      </main>

      {searchOpen && (
        <SettingsSearch
          onClose={() => setSearchOpen(false)}
          items={[
            ...(canEdit
              ? SETTINGS.map(
                  (st): SearchItem => ({
                    id: `set:${st.label}`,
                    label: st.label,
                    group: 'deck' in st.place ? 'Deck settings' : 'This slide',
                    keywords: st.keywords,
                    run: () => reveal(st.place),
                  }),
                )
              : []),
            ...(
              [
                ['Present', () => present(), 'play show fullscreen'],
                ['Presenter view', () => present(true), 'notes timer'],
                ['Share a link', () => setShareOpen(true), 'client send stats'],
                ['Download for the client (HTML)', () => void download(), 'export offline'],
                ['Download as PDF', () => void downloadPdf(), 'export print'],
                ...(canEdit
                  ? ([
                      ['Version history', () => setHistoryOpen(true), 'restore undo backup'],
                      [
                        'Add a slide',
                        () => {
                          setAddAt(null);
                          setAdding(true);
                        },
                        'new template',
                      ],
                      ['Duplicate this slide', () => current && duplicateSlide(current.id), 'copy'],
                    ] as const)
                  : []),
                ['Find and replace', () => setFindOpen(true), 'search text'],
                ['Comments', () => setCommentsOn(true), 'review feedback'],
                ['Keyboard shortcuts', () => setKeysOpen(true), 'keys help'],
                ['Light mode', () => setTheme('light'), 'theme appearance white'],
                ['Dark mode', () => setTheme('dark'), 'theme appearance black night'],
                ['Match system theme', () => setTheme('system'), 'theme appearance auto computer os light dark'],
              ] as const
            ).map(
              ([label, run, keywords]): SearchItem => ({ id: `act:${label}`, label, group: 'Actions', keywords, run }),
            ),
          ]}
        />
      )}
      {findOpen && (
        <FindReplace
          deck={deck}
          currentId={current.id}
          readOnly={!canEdit}
          onGoTo={goTo}
          onClose={() => setFindOpen(false)}
          onReplace={(apply) => {
            flushSlide.current?.();
            persist(apply);
          }}
        />
      )}
      {keysOpen && <ShortcutsSheet onClose={() => setKeysOpen(false)} />}
      {shareOpen && <ShareDialog deck={deck} readOnly={!canEdit} onClose={() => setShareOpen(false)} />}
      {printWin && (
        <PrintDeck
          deck={deckRef.current ?? deck}
          slides={visibleSlides(deckRef.current ?? deck)}
          win={printWin}
          onDone={closePrint}
        />
      )}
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

/** Speaker notes for the open slide: a slim bar under the canvas that opens into a text box. */
function SpeakerNotes({
  notes,
  open,
  onOpen,
  onChange,
  readOnly,
}: {
  notes: string;
  open: boolean;
  onOpen: (open: boolean) => void;
  onChange: (notes: string) => void;
  readOnly: boolean;
}) {
  const [text, setText] = useState(notes);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ text, onChange });
  latest.current = { text, onChange };
  // Typing commits after a pause; leaving the slide commits right away.
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        latest.current.onChange(latest.current.text);
      }
    },
    [],
  );
  const preview = notes.trim().split('\n')[0];
  return (
    <div className={cls('notes-bar', open && 'is-open')}>
      <button type="button" className="notes-toggle" onClick={() => onOpen(!open)} aria-expanded={open}>
        <StickyNote size={14} />
        <strong>Notes</strong>
        {!open && <span>{preview || (readOnly ? '' : 'Only you see them')}</span>}
        <ChevronLeft size={14} className="notes-chev" />
      </button>
      {open && (
        <textarea
          className="notes-input"
          value={text}
          readOnly={readOnly}
          autoFocus={!readOnly && !text}
          placeholder="What to say on this slide. Shown in presenter view, never to the client."
          onChange={(e) => {
            const v = e.target.value;
            setText(v);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => {
              timer.current = null;
              onChange(v);
            }, 400);
          }}
        />
      )}
    </div>
  );
}

/** The deck's name in the top bar: click to rename it in place (as in Figma). Enter or clicking away saves, Esc cancels. */
function DeckTitle({ title, editable, onRename }: { title: string; editable: boolean; onRename: (title: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);
  if (!editable) return <strong title={title}>{title}</strong>;
  const done = (save: boolean) => {
    setEditing(false);
    const next = draft.replace(/\s+/g, ' ').trim();
    if (save && next && next !== title) onRename(next);
  };
  return editing ? (
    <input
      ref={input}
      className="topbar-title-input"
      value={draft}
      maxLength={120}
      aria-label="Deck name"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => done(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          done(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          done(false);
        }
      }}
    />
  ) : (
    <button
      type="button"
      className="topbar-title-btn"
      title="Rename the deck"
      onClick={() => {
        setDraft(title);
        setEditing(true);
      }}
    >
      <strong>{title}</strong>
    </button>
  );
}

/** True below 760px wide (phones): the editor shows PhoneDeck instead of the canvas. */
function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 760px)');
    const on = () => setPhone(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return phone;
}
