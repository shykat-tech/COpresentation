'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { PanelRight } from 'lucide-react';
import { DEFAULT_TRANSITION, blankSlide, canEditTemplate, slideSteps, stripDecor, visibleSlides, withDecor, type Slide } from '@pm-deck/shared';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { AddSlideDialog } from './AddSlideDialog';
import { DECK_TABS, SlidePanel, type DeckTab } from './ControlPanel';
import { DeckSettings } from './DeckSettings';
import type { PanelSide } from './SideSwitch';
import type { ArtSelection } from './LineArtPanel';
import { StageAmbient } from './StageAmbient';
import { SettingsSearch, type SettingPlace } from './SettingsSearch';
import { cls } from './elements';
import { HistoryDrawer } from './HistoryDrawer';
import { SlideStrip } from './SlideStrip';
import { PresentStage } from './PresentStage';
import { FindReplace } from './FindReplace';
import { ShortcutsSheet } from './ShortcutsSheet';
import { PrintDeck } from './PrintDeck';
import { CommentLayer, CommentsPanel, SamePlaceNote, ShareDialog, useComments, useDeckLive } from './Collab';
import { SlideView } from './SlideView';
import { PhoneDeck } from './PhoneDeck';
import { useDeckStore } from './editor/useDeckStore';
import { useCanvasZoom } from './editor/useCanvasZoom';
import { usePresentMode } from './editor/usePresentMode';
import { useDeckExport } from './editor/useDeckExport';
import { useSlideOps } from './editor/useSlideOps';
import { usePhone } from './editor/usePhone';
import { flashSetting, isTyping, showSection } from './editor/reveal';
import { editorSearchItems } from './editor/searchItems';
import { SaveState } from './editor/SaveState';
import { TopBar } from './editor/TopBar';
import { RegenerateDialog } from './editor/RegenerateDialog';
import { PresentScreen } from './editor/PresentScreen';
import { SpeakerNotes } from './editor/SpeakerNotes';
import { StageNav, ZoomControl } from './editor/CanvasControls';
import { useSimilarOffer } from './editor/useSimilarOffer';
import { SimilarBar } from './editor/SimilarBar';
import { useDeckUndo } from './editor/useDeckUndo';
import { useDeckAi } from './editor/useDeckAi';
import { DeckBar } from './editor/DeckBar';
import { BulkBar } from './editor/BulkBar';
import { ReplaceDialog, ReplaceNote } from './editor/ReplaceDeck';
import { useReplaceDeck } from './editor/useReplaceDeck';

/**
 * The deck editor: deck rail + drawer, top bar, canvas (the open slide), filmstrip, slide inspector, and the dialogs
 * they open. The parts live in ./editor: saving (useDeckStore), zoom, present mode, downloads, slide changes, top bar.
 */
export function DeckEditor({ deckId }: { deckId: string }) {
  /** Viewers open, present and download decks; they don't change them. */
  const auth = useAuth();
  const roleEdit = auth.can('pm');
  const isAdmin = auth.can('admin');
  const store = useDeckStore(deckId, roleEdit);
  const { deck, deckRef, flushSlide, persist, flushAll } = store;
  const meRef = useMemo(() => ({ id: auth.me.id, admin: isAdmin }), [auth.me.id, isAdmin]);
  /** A template opens read-only for anyone but its creator and admins (COdesign ones: admins only). */
  const canEdit = roleEdit && (!deck?.template || canEditTemplate(deck, meRef));
  const exp = useDeckExport(deckRef, flushAll);
  const pres = usePresentMode(exp.setNote);
  const { mode } = pres;
  /** Phones get the slides as previews to check and present (PhoneDeck): the canvas needs ≥ 720px. */
  const phone = usePhone();
  const { zoom, setZoom, zoomTo, zoomStep, scrollRef } = useCanvasZoom();
  const [, setTheme] = useTheme();

  const [notesOpen, setNotesOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [gridOpen, setGridOpen] = useState(false);
  const [commentsOn, setCommentsOn] = useState(false);
  const [activeComment, setActiveComment] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [regenOpen, setRegenOpen] = useState(false);
  /** The right panel's slot for the selection's settings (EditBar portals them there). */
  const [selSlot, setSelSlot] = useState<HTMLElement | null>(null);
  /** The middle of the top bar: the open slide's tools (Insert, layers, undo…) go there. */
  const [toolSlot, setToolSlot] = useState<HTMLElement | null>(null);
  const comments = useComments(deckId, commentsOn);
  const openComments = (comments.items ?? []).filter((c) => !c.parentId && !c.resolved).length;
  const [adding, setAdding] = useState(false);
  /** The template picker was opened from the + between two slides: the new slide goes at this index. */
  const [addAt, setAddAt] = useState<number | null>(null);
  const addSlide = (at: number | null = null) => {
    setAddAt(at);
    setAdding(true);
  };

  /** A transition playing on the canvas (Motion → Preview). */
  const [preview, setPreview] = useState<{ slides: Slide[]; index: number } | null>(null);
  const previewTimers = useRef<number[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  // Moving to another slide (or leaving) stops a preview.
  useEffect(() => {
    setZoom(1);
    setPreview(null);
    previewTimers.current.forEach(clearTimeout);
  }, [currentId, setZoom]);
  useEffect(() => () => previewTimers.current.forEach(clearTimeout), []);

  /** The right panel: the open slide's settings, or the deck's (and which group of those, remembered in the browser). */
  const [side, setSide] = useState<PanelSide>('slide');
  const [deckTab, setDeckTabState] = useState<DeckTab>('brand');
  const setDeckTab = useCallback((t: DeckTab) => {
    setDeckTabState(t);
    try {
      localStorage.setItem('co-deck-tab', t);
    } catch {}
  }, []);
  const [rightOpen, setRightOpen] = useState(true);
  useEffect(() => {
    // Below 1300px the panel floats over the canvas: start with it closed there (the tab on the canvas's right edge opens it).
    if (window.matchMedia('(max-width: 1299px)').matches) setRightOpen(false);
    try {
      const t = localStorage.getItem('co-deck-tab');
      if (DECK_TABS.some((x) => x.id === t)) setDeckTabState(t as DeckTab);
    } catch {}
  }, []);
  /** The line drawing selected on the canvas (its options show in the right panel). */
  const [artSel, setArtSel] = useState<ArtSelection | null>(null);
  /** Bring a setting to the front: open the panel on its side (and group), then scroll to it and flash it. */
  const reveal = useCallback(
    (place: SettingPlace, focus = true) => {
      setCommentsOn(false);
      setRightOpen(true);
      setSide('deck' in place ? 'deck' : 'slide');
      if ('deck' in place) setDeckTab(place.deck);
      if (place.setting) flashSetting('deck' in place ? '.deck-drawer' : '.inspector', place.setting, focus);
    },
    [setDeckTab],
  );
  // Selecting a line drawing opens its options in the right panel.
  const artPath = artSel?.path ?? null;
  useEffect(() => {
    if (artPath) reveal({ slide: true, setting: 'line-art' }, false);
  }, [artPath, reveal]);

  const visible = useMemo(() => (deck ? visibleSlides(deck) : []), [deck]);
  const navList: Slide[] = mode === 'present' ? visible : (deck?.slides ?? []);
  const current =
    navList.find((s) => s.id === currentId) ?? (mode === 'present' ? visible[0] : deck?.slides[0]) ?? undefined;
  const index = current ? navList.indexOf(current) : 0;
  const visibleNumber = current ? visible.indexOf(current) + 1 : 0;
  const goTo = useCallback((id: string) => setCurrentId(id), []);
  const ops = useSlideOps({ persist, deckRef, flushSlide, currentId: current?.id, open: setCurrentId });
  /** "Same design for the other section breaks?" after a design change on the open slide. */
  const similar = useSimilarOffer({ deck, current: mode === 'edit' ? current : undefined, deckRef, flushSlide, persist, me: meRef, canEdit });

  /** Slides picked in the filmstrip (Ctrl / Shift-click, checkboxes): bulk edit and Ask AI work on them. */
  const [pickedRaw, setPicked] = useState<string[]>([]);
  const picked = useMemo(() => (deck ? pickedRaw.filter((id) => deck.slides.some((s) => s.id === id)) : []), [deck, pickedRaw]);
  const flushOpen = useCallback(() => flushSlide.current?.(), [flushSlide]);
  const undoable = useDeckUndo(persist, flushOpen);
  const deckAi = useDeckAi({ deckRef, flushSlide, flushAll, persist, remember: undoable.remember, isAdmin });
  const [askSignal, setAskSignal] = useState(0);
  const replacing = useReplaceDeck({
    deckRef,
    persist,
    flushAll,
    flushOpen,
    undo: ops.undo,
    open: setCurrentId,
    settle: () => {
      deckAi.stop();
      undoable.dismiss();
      setPicked([]);
    },
  });
  /** A change to several slides at once, with one Undo. */
  const bulk = useCallback(
    (change: () => void, text: string) => {
      flushOpen();
      const before = deckRef.current;
      change();
      if (before && deckRef.current && deckRef.current !== before) undoable.remember(before, deckRef.current, text);
    },
    [deckRef, flushOpen, undoable],
  );

  // ---------- live editing ----------
  const live = useDeckLive({
    deckId,
    me: auth.me,
    slideId: mode === 'edit' ? currentId ?? deck?.slides[0]?.id : undefined,
    onRemoteSave: () => void store.pullRemote(),
  });
  store.announceRef.current = live.announceSave;

  // ---------- stepping ----------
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

  // ---------- keyboard ----------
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
        zoomStep(e.code === 'Digit0' || e.code === 'Numpad0' ? 0 : e.code === 'Equal' || e.code === 'NumpadAdd' ? 1 : -1);
        return;
      }
      if (isTyping(e.target) || historyOpen || adding || replacing.open) return;
      if (e.key === 'Escape' && mode === 'edit') setPicked([]);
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
  }, [step, historyOpen, adding, replacing.open, mode, zoomStep]);

  const touch = useRef<number | null>(null);

  const present = async (withPresenter = false) => {
    flushSlide.current?.();
    if (current?.hidden) setCurrentId(visible[0]?.id ?? null);
    await pres.start(withPresenter);
  };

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

  if (mode === 'present') {
    return (
      <PresentScreen
        deck={deck}
        slides={visible}
        index={Math.max(0, visible.indexOf(current))}
        step={buildStep}
        onStep={step}
        goTo={goTo}
        presenterWin={pres.presenterWin}
        onOpenPresenter={pres.openPresenter}
        onClosePresenter={pres.closePresenter}
        onExit={pres.exit}
      />
    );
  }

  const saveState = <SaveState status={store.status} savedAt={store.savedAt} onRetry={() => void flushAll()} />;
  const shareDialog = shareOpen && <ShareDialog deck={deck} readOnly={!canEdit} onClose={() => setShareOpen(false)} />;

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
        {shareDialog}
      </>
    );
  }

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
          editable={canEdit}
          number={visibleNumber || index + 1}
          onCommit={ops.commit}
          onPending={store.markPending}
          flushRef={flushSlide}
          goTo={goTo}
          isAdmin={isAdmin}
          onApplyDeck={(fn) =>
            // With each slide's template decorations, so a style reaches its labels and footer too.
            persist((d) => ({
              ...d,
              slides: d.slides.map((sl) => ({ ...sl, content: stripDecor(fn(withDecor(sl.content, sl.block)), sl.block) })),
            }))
          }
          onScene={(scene) => ops.patchSlide(current.id, { scene })}
          onArtSelect={setArtSel}
          onShowArt={() => reveal({ slide: true, setting: 'line-art' }, false)}
          onBackgroundSelect={() => reveal({ slide: true, setting: 'scene' }, false)}
          onAiPatch={(patch, before) => {
            ops.patchSlide(current.id, patch);
            const d = deckRef.current;
            if (d) undoable.remember({ ...d, slides: d.slides.map((s) => (s.id === before.id ? before : s)) }, d, 'Ask AI changed this slide');
          }}
          onRemoved={(removed, here) =>
            ops.undo.offer(removed.text, () => {
              if (here()) return;
              // Another slide is open by now: put it back in the deck and go there.
              flushOpen();
              persist((d) => ({
                ...d,
                slides: d.slides.map((s) => (s.id === current.id ? { ...s, content: stripDecor(removed.restore(withDecor(s.content, s.block)), s.block) } : s)),
              }));
              setCurrentId(current.id);
            })
          }
          deckAi={{
            ask: (t, scope) => void deckAi.ask(t, scope === 'picked' ? picked : undefined),
            picked: picked.length,
            busy: !!deckAi.run,
            openSignal: askSignal,
          }}
          panelSlot={selSlot}
          toolSlot={toolSlot}
          onMoreSettings={() => {
            reveal({ slide: true }, false);
            showSection('.inspector', '.sel-pane');
          }}
        />
      )}
    </div>
  );

  return (
    <div
      className={cls(
        'editor',
        ((canEdit && rightOpen) || commentsOn) && 'has-right',
        commentsOn && 'is-commenting',
      )}
    >
      <StageAmbient deck={deck} slide={current} />
      {exp.note && (
        <div className="export-note" role="status">
          <span>{exp.note}</span>
          <button type="button" className="icon-btn" onClick={() => exp.setNote(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      {canEdit && !exp.note && <ReplaceNote state={replacing} />}

      <TopBar
        deck={deck}
        canEdit={canEdit}
        saveState={saveState}
        peers={live.peers}
        me={auth.me}
        onGoTo={goTo}
        onRename={(title) => persist((d) => ({ ...d, title }))}
        onReview={(review) => persist((d) => ({ ...d, settings: { ...d.settings, review } }))}
        onSearch={() => setSearchOpen(true)}
        exporting={exp.exporting}
        onDownload={() => void exp.download()}
        onDownloadPdf={() => void exp.downloadPdf()}
        onHistory={() => setHistoryOpen(true)}
        commentsOn={commentsOn}
        openComments={openComments}
        onToggleComments={() => setCommentsOn((o) => !o)}
        onPresent={(withPresenter) => void present(withPresenter)}
        onFind={() => setFindOpen(true)}
        onKeys={() => setKeysOpen(true)}
        toolSlot={setToolSlot}
        onShare={() => setShareOpen(true)}
        onRegenerate={() => setRegenOpen(true)}
        onReplaceDeck={() => replacing.setOpen(true)}
      />

      <main className="workspace">
        <SlideStrip
          picked={picked}
          onPick={canEdit ? setPicked : undefined}
          onMoveMany={(ids, to) => bulk(() => ops.moveSlides(ids, to), `Moved ${ids.length} slides`)}
          working={deckAi.run?.working}
          deck={deck}
          visible={visible}
          currentId={current.id}
          onSelect={(id) => {
            goTo(id);
            setGridOpen(false);
          }}
          grid={gridOpen}
          onToggleGrid={() => setGridOpen((g) => !g)}
          onSection={(id, name) => ops.patchSlide(id, { section: name })}
          onApplySimilar={canEdit ? similar.applyNow : undefined}
          onMove={ops.moveSlide}
          onDuplicate={ops.duplicateSlide}
          onSetShown={ops.setShown}
          onDelete={ops.deleteSlide}
          onAdd={() => addSlide()}
          onPaste={ops.pasteAfter}
          onInsert={(at, kind) => (kind === 'blank' ? ops.insertAt(at, blankSlide()) : addSlide(at))}
          readOnly={!canEdit}
        />
        <div className="stage-col">
          <div className={cls('stage-frame', zoom !== 1 && 'is-zoomed')} style={{ '--zoom': zoom } as CSSProperties}>
            <div className="stage-scroll" ref={scrollRef}>
              {stage}
            </div>
            <SamePlaceNote peers={live.peers} slideId={current.id} />
            {!preview && (deckAi.run || undoable.change) ? (
              <DeckBar run={deckAi.run} onStop={deckAi.stop} change={undoable.change} onDismiss={undoable.dismiss} />
            ) : (
              !preview && <SimilarBar key={current.id} offer={similar.offer} slide={current} />
            )}
            {canEdit && !rightOpen && !commentsOn && (
              <button type="button" className="panel-tab" onClick={() => setRightOpen(true)} title="Show the settings" aria-label="Show the settings">
                <PanelRight size={15} />
              </button>
            )}
          </div>
          {/* Under the canvas, never over the slide: zoom, and Ask AI's place (a portal from AskAI) */}
          <div className="stage-dock">
            <ZoomControl zoom={zoom} zoomTo={zoomTo} onFit={() => setZoom(1)} />
            {canEdit && <div className="ask-slot" />}
          </div>
          <SpeakerNotes
            key={current.id}
            notes={current.notes ?? ''}
            open={notesOpen}
            onOpen={setNotesOpen}
            readOnly={!canEdit}
            onChange={(notes) => ops.patchSlide(current.id, { notes: notes || undefined })}
          />
          <StageNav index={index} total={navList.length} onStep={step} onPresent={() => void present()} />
          {canEdit && picked.length > 1 && (
            <BulkBar
              deck={deck}
              picked={picked}
              onPick={setPicked}
              onPatch={(patch, label) => bulk(() => ops.patchMany(picked, patch), `Changed the ${label} of ${picked.length} slides`)}
              onSlides={(fn, label) =>
                bulk(() => persist((d) => ({ ...d, slides: d.slides.map((s) => (picked.includes(s.id) ? fn(s) : s)) })), `Changed the ${label} on ${picked.length} slides`)
              }
              onSetShown={(shown) => bulk(() => ops.setShown(picked, shown), `${shown ? 'Showed' : 'Hid'} ${picked.length} slides`)}
              onDuplicate={() => bulk(() => ops.duplicateSlides(picked), `Duplicated ${picked.length} slides`)}
              onDelete={() => ops.deleteSlides(picked)}
              onAsk={() => {
                setGridOpen(false);
                setAskSignal((n) => n + 1);
              }}
            />
          )}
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
        {!commentsOn && canEdit && rightOpen && side === 'deck' && (
          <DeckSettings
            deck={deck}
            tab={deckTab}
            onTab={setDeckTab}
            onDeck={ops.changeDeck}
            beforeChange={flushAll}
            onGoTo={goTo}
            onPreview={previewTransition}
            onSide={setSide}
            onClose={() => setRightOpen(false)}
          />
        )}
        {!commentsOn && canEdit && rightOpen && side === 'slide' && (
          <SlidePanel
            onSide={setSide}
            onContent={(change) => {
              flushOpen();
              persist((d) => ({
                ...d,
                slides: d.slides.map((s) => (s.id === current.id ? { ...s, content: stripDecor(change(withDecor(s.content, s.block)), s.block) } : s)),
              }));
            }}
            onPreview={previewTransition}
            deck={deck}
            slide={current}
            number={index + 1}
            total={deck.slides.length}
            shown={visible.includes(current)}
            onSetShown={(shown) => ops.setShown(current.id, shown)}
            onSlide={(patch) => ops.patchSlide(current.id, patch)}
            onSettings={(patch) => persist((d) => ({ ...d, settings: { ...d.settings, ...patch } }))}
            onBackgroundOnAll={() => bulk(() => ops.backgroundOnAll(current.id), `Same background on all ${deck.slides.length} slides`)}
            onDeck={persist}
            onDuplicate={() => ops.duplicateSlide(current.id)}
            onDelete={() => ops.deleteSlide(current.id)}
            onUndo={ops.undo.offer}
            onClose={() => setRightOpen(false)}
            art={artSel}
            selSlot={setSelSlot}
          />
        )}
      </main>

      {searchOpen && (
        <SettingsSearch
          onClose={() => setSearchOpen(false)}
          items={editorSearchItems({
            canEdit,
            reveal,
            present: (withPresenter) => void present(withPresenter),
            share: () => setShareOpen(true),
            download: () => void exp.download(),
            downloadPdf: () => void exp.downloadPdf(),
            history: () => setHistoryOpen(true),
            regenerate: deck.template ? undefined : () => setRegenOpen(true),
            replaceDeck: deck.template ? undefined : () => replacing.setOpen(true),
            addSlide: () => addSlide(),
            duplicateSlide: () => ops.duplicateSlide(current.id),
            find: () => setFindOpen(true),
            comments: () => setCommentsOn(true),
            keys: () => setKeysOpen(true),
            setTheme,
          })}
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
      {shareDialog}
      {exp.printWin && (
        <PrintDeck
          deck={deckRef.current ?? deck}
          slides={visibleSlides(deckRef.current ?? deck)}
          win={exp.printWin}
          onDone={exp.closePrint}
        />
      )}
      {adding && (
        <AddSlideDialog
          deck={deck}
          visible={visible}
          onClose={() => setAdding(false)}
          onPick={(slide) => {
            setAdding(false);
            if (addAt !== null) ops.insertAt(addAt, slide);
            else ops.insertAfter(current.id, slide);
          }}
        />
      )}
      {historyOpen && (
        <HistoryDrawer deck={deck} onClose={() => setHistoryOpen(false)} beforeChange={flushAll} onRestored={(d) => (ops.undo.clear(), store.restored(d))} />
      )}
      {replacing.open && <ReplaceDialog deck={deck} state={replacing} />}
      {regenOpen && (
        <RegenerateDialog
          deck={deck}
          beforeChange={flushAll}
          onLook={persist}
          onDone={(d) => {
            ops.undo.clear();
            store.restored(d);
            store.announceRef.current();
          }}
          onClose={() => setRegenOpen(false)}
        />
      )}
    </div>
  );
}
