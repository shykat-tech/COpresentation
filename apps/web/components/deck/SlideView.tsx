'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getAt,
  isElement,
  resolveLayer,
  setAt,
  type Content,
  type ContentNode,
  type Deck,
  type DeckElement,
  type Slide,
  type TextElement,
} from '@pm-deck/shared';
import { api } from '@/lib/api';
import { BLOCKS } from './blocks';
import { SlideContext, type SlideCtx } from './context';
import { EditBar } from './EditBar';
import { cls } from './elements';
import { ImmersiveBackdrop } from './ImmersiveBackdrop';
import { slideTheme } from './theme';
import { layoutOf } from './layouts';

export interface SlideViewProps {
  deck: Deck;
  slide: Slide;
  visible: Slide[];
  editable: boolean;
  number: number;
  onCommit: (slideId: string, content: Content) => void;
  onDirtyChange?: (dirty: boolean) => void;
  goTo: (slideId: string) => void;
}

/** Plain-text summary of a slide, sent to the AI as context. */
function slideText(node: ContentNode, out: string[] = []): string[] {
  if (isElement(node)) {
    if (node.kind === 'text') out.push((node as TextElement).value);
  } else if (Array.isArray(node)) node.forEach((n) => slideText(n, out));
  else if (node && typeof node === 'object') Object.values(node).forEach((n) => slideText(n, out));
  return out;
}

export function SlideView({ deck, slide, visible, editable, number, onCommit, onDirtyChange, goTo }: SlideViewProps) {
  const [draft, setDraft] = useState<Content | null>(null);
  const draftRef = useRef<Content | null>(null);
  draftRef.current = draft;
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const content = draft ?? slide.content;
  const layer = resolveLayer(deck, slide);
  const theme = useMemo(() => slideTheme(deck, slide), [deck, slide]);
  const dirty = draft !== null;

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const update = useCallback(
    (path: string, value: ContentNode) => {
      setDraft((prev) => setAt(prev ?? slide.content, path, value));
      setError(null);
    },
    [slide.content],
  );

  const ctx: SlideCtx = {
    deck,
    slide,
    content,
    layer,
    editable,
    visible,
    selectedPath: editable ? selected : null,
    select: (path) => {
      setSelected(path);
      setError(null);
    },
    update,
    get: <T extends ContentNode = DeckElement>(path: string) => getAt(content, path) as T | undefined,
    goTo,
  };

  const selectedEl = selected ? (getAt(content, selected) as ContentNode) : null;
  const element = isElement(selectedEl) ? selectedEl : null;

  const save = () => {
    // Commit any text field that is still focused before saving.
    (document.activeElement as HTMLElement | null)?.blur?.();
    requestAnimationFrame(() => {
      if (draftRef.current) onCommit(slide.id, draftRef.current);
      setDraft(null);
      setSelected(null);
      setError(null);
    });
  };

  const ask = async (instruction: string) => {
    if (!selected || !element) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.editElement({
        element,
        instruction,
        context: {
          client: deck.client.name,
          industry: deck.client.industry,
          block: slide.block,
          slideText: slideText(content).join(' | ').slice(0, 2000),
          // From the deck builder, so edits stay grounded in what we know about the client.
          research: deck.research?.summary,
          brief: deck.brief?.slice(0, 3000),
        },
      });
      update(selected, res.element);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'AI request failed');
    } finally {
      setBusy(false);
    }
  };

  const Block = BLOCKS[slide.block];
  const showBar = editable;

  return (
    <SlideContext.Provider value={ctx}>
      <div className="slide-shell">
        {showBar && (
          <EditBar
            path={selected}
            element={element}
            dirty={dirty}
            busy={busy}
            error={error}
            onAsk={ask}
            onChange={(el) => selected && update(selected, el)}
            onSave={save}
            onDiscard={() => {
              setDraft(null);
              setSelected(null);
              setError(null);
            }}
          />
        )}
        <section
          className={cls(
            'slide',
            `lvl-${layer}`,
            `tone-${theme.tone}`,
            theme.accentBrand && 'accent-brand',
            `block-${slide.block}`,
            `layout-${layoutOf(slide).variant}`,
            !layoutOf(slide).borders && 'no-borders',
            !layoutOf(slide).art && 'no-art',
            editable && 'is-editing',
          )}
          style={theme.vars}
          onClick={() => editable && ctx.select(null)}
          data-slide={slide.id}
        >
          {layer === 'immersive' && (
            <ImmersiveBackdrop
              key={theme.scene.preset === 'orbs' ? 'orbs' : 'shader'}
              preset={theme.scene.preset}
              noise={theme.scene.noise}
              speed={theme.scene.speed}
              intensity={theme.scene.intensity}
              grain={theme.scene.grain}
              colorA={theme.scene.colorA}
              colorB={theme.scene.colorB}
              background={theme.scene.background}
              orb={theme.scene.orb}
            />
          )}
          {layer !== 'regular' && <div className="glow" aria-hidden />}
          {layer !== 'regular' && <div className="grain" aria-hidden />}
          <div className="slide-inner">
            <Block />
          </div>
          <footer className="slide-foot">
            <span>
              {deck.client.name} × COdesign
            </span>
            <span>{number}</span>
          </footer>
          {slide.hidden && editable && <div className="hidden-flag">Hidden from the deck</div>}
        </section>
      </div>
    </SlideContext.Provider>
  );
}
