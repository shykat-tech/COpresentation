'use client';

import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, LibraryBig, Locate, ScanSearch, Trash2, X } from 'lucide-react';
import {
  liveUrl,
  refContent,
  refDisplay,
  type Content,
  type ContentNode,
  type MockupFrame,
  type RefDisplay,
  type RefShot,
  type RefTier,
  type SectionBox,
  type TextElement,
} from '@pm-deck/shared';
import { api } from '@/lib/api';
import { ReferencePicker } from '@/components/library/ReferencePicker';
import { useSlide } from '../context';
import { cls, Img, T } from '../elements';
import { layoutOf } from '../layouts';

const TIERS: RefTier[] = ['primary', 'secondary', 'tertiary'];

const textOf = (n: ContentNode | undefined) => ((n as TextElement | undefined)?.value ?? '').trim();
const stop = (fn: () => void) => (e: MouseEvent) => {
  e.stopPropagation();
  fn();
};

/** Frame for the pictures: the slide's choice, or each picture's own ('auto'). Moodboards are frameless. */
function frameFor(d: RefDisplay, variant: string): MockupFrame | undefined {
  if (variant === 'mood') return 'none';
  return d.frame === 'auto' ? undefined : d.frame;
}

/** PM-only strip under a reference while editing: who added it, tier, remove. */
function RefInternal({ i }: { i: number }) {
  const { get, update, select } = useSlide();
  const ref = get<Content>(`refs.${i}`) as Content | undefined;
  if (!ref) return null;
  return (
    <div className="ref-internal">
      <span>Added by {String(ref.addedBy ?? '—')}</span>
      <select
        value={String(ref.tier)}
        onChange={(e) => update(`refs.${i}.tier`, e.target.value)}
        aria-label="Reference tier"
      >
        {TIERS.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="ref-remove"
        aria-label="Remove this reference from the slide"
        title="Remove from slide"
        onClick={(e) => {
          e.stopPropagation();
          select(null);
          const refs = (get<Content[]>('refs') ?? []) as Content[];
          update('refs', refs.filter((_, j) => j !== i) as ContentNode);
        }}
      >
        <Trash2 size={13} />
      </button>
    </div>
  );
}

/** "See it on the page" + "Open live" for one reference. */
function RefLinks({ i, d, onView }: { i: number; d: RefDisplay; onView: (i: number) => void }) {
  const { get } = useSlide();
  const ref = get<Content>(`refs.${i}`) as Content | undefined;
  if (!ref) return null;
  const url = String(ref.url ?? '');
  if (!d.viewer && !(d.live && url)) return null;
  return (
    <div className="ref-links">
      {d.viewer && (
        <button type="button" className="ref-link" onClick={stop(() => onView(i))}>
          <ScanSearch size={13} /> See it on the page
        </button>
      )}
      {d.live && url && (
        <a
          href={liveUrl(url, ref.anchor ? String(ref.anchor) : undefined)}
          target="_blank"
          rel="noreferrer"
          className="ref-link"
          onClick={(e) => e.stopPropagation()}
        >
          Open live <ExternalLink size={12} />
        </a>
      )}
    </div>
  );
}

/** The picture; while presenting, clicking it opens the full-page view. */
function RefMedia({
  i,
  d,
  frame,
  onView,
}: {
  i: number;
  d: RefDisplay;
  frame?: MockupFrame;
  onView: (i: number) => void;
}) {
  const { get, editable } = useSlide();
  const label = textOf(get(`refs.${i}.section`));
  const opens = d.viewer && !editable;
  return (
    <div
      className={cls('ref-media', opens && 'opens')}
      onClick={opens ? stop(() => onView(i)) : undefined}
      title={opens ? 'See it on the page' : undefined}
    >
      <Img p={`refs.${i}.image`} label={label} frame={frame} />
      {d.viewer && editable && (
        <button type="button" className="ref-peek" onClick={stop(() => onView(i))} title="See it on the page">
          <ScanSearch size={14} />
        </button>
      )}
    </div>
  );
}

function RefDetails({ i, d, onView, big }: { i: number; d: RefDisplay; onView: (i: number) => void; big?: boolean }) {
  const { get, editable } = useSlide();
  const ref = get<Content>(`refs.${i}`) as Content | undefined;
  if (!ref) return null;
  const type = String(ref.siteType ?? '');
  return (
    <div className={cls('ref-meta', big && 'is-big')}>
      <T p={`refs.${i}.section`} className="ref-section" />
      {d.site && (
        <div className="ref-row">
          <T p={`refs.${i}.site`} as="span" className="ref-site" />
          {type && <span className="ref-type">{type}</span>}
        </div>
      )}
      {d.why && (editable || textOf(ref.why)) && <T p={`refs.${i}.why`} className="ref-why" />}
      <RefLinks i={i} d={d} onView={onView} />
      {editable && <RefInternal i={i} />}
    </div>
  );
}

function RefCard({
  i,
  d,
  frame,
  onView,
  fill,
}: {
  i: number;
  d: RefDisplay;
  frame?: MockupFrame;
  onView: (i: number) => void;
  /** The picture takes the card's height (a single reference). */
  fill?: boolean;
}) {
  return (
    <article className="ref-card">
      <div className={cls('ref-card-media', fill && 'ref-fill')}>
        <RefMedia i={i} d={d} frame={frame} onView={onView} />
      </div>
      <RefDetails i={i} d={d} onView={onView} />
    </article>
  );
}

// ---------- layouts ----------

function Grid({ list, d, frame, onView }: LayoutProps) {
  const cols = d.columns || Math.min(Math.max(list.length, 1), 3);
  return (
    <div className={cls('ref-grid', `cols-${cols}`, list.length === 1 && 'is-single')}>
      {list.map((i) => (
        <RefCard key={i} i={i} d={d} frame={frame} onView={onView} fill={list.length === 1} />
      ))}
    </div>
  );
}

function List({ list, d, frame, onView }: LayoutProps) {
  return (
    <div className={cls('ref-list', list.length > 3 && 'two-cols')}>
      {list.map((i) => (
        <article key={i} className={cls('ref-card ref-row-card', list.length > 2 && 'ref-fill')}>
          <RefMedia i={i} d={d} frame={frame} onView={onView} />
          <RefDetails i={i} d={d} onView={onView} />
        </article>
      ))}
    </div>
  );
}

/** One reference large with its story beside it; the other picks wait in a list to swap in. */
function Spotlight({ list, d, frame, onView }: LayoutProps) {
  const { get } = useSlide();
  const [active, setActive] = useState(0);
  const cur = list[Math.min(active, list.length - 1)];
  if (cur === undefined) return null;
  return (
    <div className="ref-spot">
      <div className="ref-spot-main ref-fill">
        <RefMedia i={cur} d={d} frame={frame} onView={onView} />
      </div>
      <div className="ref-spot-side">
        <RefDetails i={cur} d={d} onView={onView} big />
        {list.length > 1 && (
          <div className="ref-spot-more">
            <T p="deco.moreLabel" className="ref-more-label" />
            {list.map((i, n) =>
              i === cur ? null : (
                <button key={i} type="button" className="ref-spot-pick" onClick={stop(() => setActive(n))}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {get<Content>(`refs.${i}.image`) && (
                    <img src={String((get<Content>(`refs.${i}.image`) as Content).src ?? '')} alt="" />
                  )}
                  <span>
                    <b>{textOf(get(`refs.${i}.section`))}</b>
                    <small>{textOf(get(`refs.${i}.site`))}</small>
                  </span>
                </button>
              ),
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** One at a time, big, with arrows and dots: for walking the client through each pick. */
function Focus({ list, d, frame, onView }: LayoutProps) {
  const [at, setAt] = useState(0);
  const n = list.length;
  const idx = Math.min(at, n - 1);
  const cur = list[idx];
  if (cur === undefined) return null;
  const go = (k: number) => setAt((idx + k + n) % n);
  return (
    <div className="ref-focus">
      <div className="ref-focus-stage ref-fill">
        {n > 1 && (
          <button type="button" className="ref-arrow" onClick={stop(() => go(-1))} aria-label="Previous reference">
            <ChevronLeft size={20} />
          </button>
        )}
        <RefMedia key={cur} i={cur} d={d} frame={frame} onView={onView} />
        {n > 1 && (
          <button type="button" className="ref-arrow" onClick={stop(() => go(1))} aria-label="Next reference">
            <ChevronRight size={20} />
          </button>
        )}
      </div>
      <div className="ref-focus-foot">
        <RefDetails i={cur} d={d} onView={onView} />
        {n > 1 && (
          <div className="ref-dots" role="tablist" aria-label="References">
            {list.map((i, k) => (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={k === idx}
                aria-label={`Reference ${k + 1}`}
                className={k === idx ? 'on' : undefined}
                onClick={stop(() => setAt(k))}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Frameless tiles in a bento: a mood wall of the sections, captions on the pictures. */
function Mood({ list, d, frame, onView }: LayoutProps) {
  const { get } = useSlide();
  return (
    <div className={cls('ref-mood', `n-${Math.min(list.length, 5)}`)}>
      {list.slice(0, 5).map((i) => (
        <figure key={i} className="ref-tile">
          <RefMedia i={i} d={d} frame={frame} onView={onView} />
          <figcaption>
            <b>{textOf(get(`refs.${i}.section`))}</b>
            {d.site && <span>{textOf(get(`refs.${i}.site`))}</span>}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

interface LayoutProps {
  list: number[];
  d: RefDisplay;
  frame?: MockupFrame;
  onView: (i: number) => void;
}

const LAYOUT_VIEWS: Record<string, (p: LayoutProps) => ReactNode> = {
  grid: Grid,
  showcase: Spotlight,
  list: List,
  focus: Focus,
  mood: Mood,
};

// ---------- full-page view ----------

/**
 * The reference's full page with the section we like highlighted and scrolled into view, so the
 * client sees what we mean in context. Works offline in the client file (the screenshot is packed in).
 */
function RefViewer({
  order,
  at,
  onAt,
  onClose,
}: {
  order: number[];
  at: number;
  onAt: (i: number) => void;
  onClose: () => void;
}) {
  const { get } = useSlide();
  const i = order[at];
  const ref = get<Content>(`refs.${i}`) as Content | undefined;
  const scroller = useRef<HTMLDivElement>(null);
  const shot = ref?.shot as unknown as RefShot | undefined;
  const box = ref?.box as unknown as SectionBox | undefined;
  const image = ref?.image as Content | undefined;

  const toSection = useCallback(
    (smooth: boolean) => {
      const el = scroller.current;
      if (!el || !shot || !box) return;
      const scale = el.clientWidth / shot.width;
      const top = box.y * scale - Math.max(24, (el.clientHeight - box.height * scale) / 2);
      el.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
    },
    [shot, box],
  );

  // Esc closes the view only (not the presentation); arrows step through the references.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && order.length > 1) onAt((at + 1) % order.length);
      else if (e.key === 'ArrowLeft' && order.length > 1) onAt((at - 1 + order.length) % order.length);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [at, order.length, onAt, onClose]);

  if (!ref) return null;
  const url = String(ref.url ?? '');
  const why = textOf(ref.why);
  const type = String(ref.siteType ?? '');
  return (
    <div className="ref-viewer" role="dialog" aria-label="Reference on its page" onClick={(e) => e.stopPropagation()}>
      <div className="ref-viewer-page" ref={scroller}>
        {shot ? (
          <div className="ref-viewer-shot" style={{ aspectRatio: `${shot.width} / ${shot.height}` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shot.src} alt={`Full page of ${textOf(ref.site)}`} onLoad={() => toSection(false)} />
            {box && (
              <div
                key={i}
                className="ref-viewer-box"
                style={{ top: `${(box.y / shot.height) * 100}%`, height: `${(box.height / shot.height) * 100}%` }}
              >
                <span>{textOf(ref.section) || 'This section'}</span>
              </div>
            )}
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="ref-viewer-image" src={String(image?.src ?? '')} alt={String(image?.alt ?? '')} />
        )}
      </div>
      <aside className="ref-viewer-side">
        <button type="button" className="ref-viewer-close" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
        <p className="eyebrow">
          Reference {at + 1} of {order.length}
        </p>
        <h3>{textOf(ref.section) || 'Section'}</h3>
        <p className="ref-viewer-site">
          {textOf(ref.site)}
          {type && ` · ${type}`}
        </p>
        {why && <p className="ref-viewer-why">{why}</p>}
        <div className="ref-viewer-actions">
          {shot && box && (
            <button type="button" className="ref-link" onClick={() => toSection(true)}>
              <Locate size={13} /> Back to the section
            </button>
          )}
          {url && (
            <a
              className="ref-link"
              href={liveUrl(url, ref.anchor ? String(ref.anchor) : undefined)}
              target="_blank"
              rel="noreferrer"
            >
              Open the live site <ExternalLink size={12} />
            </a>
          )}
        </div>
        {order.length > 1 && (
          <div className="ref-viewer-nav">
            <button
              type="button"
              onClick={() => onAt((at - 1 + order.length) % order.length)}
              aria-label="Previous reference"
            >
              <ChevronLeft size={18} />
            </button>
            <button type="button" onClick={() => onAt((at + 1) % order.length)} aria-label="Next reference">
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}

// ---------- the slide ----------

export function References() {
  const { get, update, editable, deck, slide } = useSlide();
  const { variant } = layoutOf(slide);
  const d = refDisplay(slide);
  const frame = frameFor(d, variant);
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const refs = (get<Content[]>('refs') ?? []) as Content[];
  const byTier = (tier: RefTier) =>
    refs
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => r.tier === tier)
      .map(({ i }) => i);
  const primary = byTier('primary');
  const extra = [...byTier('secondary'), ...byTier('tertiary')];
  const order = [...primary, ...extra];

  // References added before the full-page view existed: fetch their screenshot, section and notes once.
  const staleKey = refs
    .filter((r) => r.refId && r.why === undefined)
    .map((r) => String(r.refId))
    .join(',');
  useEffect(() => {
    if (!editable || !staleKey) return;
    let cancelled = false;
    Promise.all(staleKey.split(',').map((id) => api.getReference(id).catch(() => null))).then((items) => {
      if (cancelled) return;
      const now = (get<Content[]>('refs') ?? []) as Content[];
      const next = now.map((r) => {
        if (!r.refId || r.why !== undefined) return r;
        const item = items.find((it) => it?.id === r.refId);
        if (!item) return { ...r, why: { kind: 'text', role: 'body', value: '' } } as Content;
        const fresh = refContent(item, r.tier as RefTier);
        const { shot, box, anchor, why } = fresh;
        return {
          ...r,
          why,
          ...(shot ? { shot } : {}),
          ...(box ? { box } : {}),
          ...(anchor ? { anchor } : {}),
        } as Content;
      });
      update('refs', next as ContentNode);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, staleKey]);

  const view = (i: number) => setViewing(Math.max(0, order.indexOf(i)));
  const View = LAYOUT_VIEWS[variant] ?? Grid;

  return (
    <div className={cls('b-refs', `refs-${variant}`)}>
      <div className="refs-head">
        <div className="stagger">
          <T p="eyebrow" className="eyebrow" />
          <T p="title" as="h2" className="display" />
          <T p="intro" className="lead" />
        </div>
        <div className="refs-actions">
          {editable && (
            <button type="button" className="ghost-btn" onClick={stop(() => setPicking(true))}>
              <LibraryBig size={15} /> Add from library
            </button>
          )}
          {extra.length > 0 && (
            <button type="button" className="ghost-btn" onClick={stop(() => setOpen(true))}>
              More references <span className="count">{extra.length}</span>
            </button>
          )}
        </div>
      </div>
      {picking && (
        <ReferencePicker
          industry={deck.client.industry}
          service={slide.service === 'tech' || slide.service === 'design' ? slide.service : undefined}
          used={refs.map((r) => String(r.refId ?? '')).filter(Boolean)}
          defaultTier={primary.length < 3 ? 'primary' : 'secondary'}
          onPick={(item, tier) =>
            update('refs', [...refs, refContent(item, tier, d.frame === 'auto' ? 'browser' : d.frame)] as ContentNode)
          }
          onClose={() => setPicking(false)}
        />
      )}

      <div className="refs-body stagger">
        {primary.length ? (
          <View list={primary} d={d} frame={frame} onView={view} />
        ) : (
          editable && <p className="refs-empty">No main references yet. Add some from the library.</p>
        )}
      </div>

      {open && (
        <div className="ref-drawer" role="dialog" aria-label="More references" onClick={(e) => e.stopPropagation()}>
          <div className="ref-drawer-head">
            <h3>More references</h3>
            <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Close">
              <X size={18} />
            </button>
          </div>
          {(['secondary', 'tertiary'] as RefTier[]).map((tier) => {
            const list = byTier(tier);
            if (!list.length) return null;
            return (
              <section key={tier}>
                <h4 className="eyebrow">{tier === 'secondary' ? 'Secondary' : 'More (tertiary)'}</h4>
                <div className="ref-drawer-grid">
                  {list.map((i) => (
                    <RefCard key={i} i={i} d={{ ...d, why: false }} frame={frame} onView={view} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {viewing !== null && order.length > 0 && (
        <RefViewer
          order={order}
          at={Math.min(viewing, order.length - 1)}
          onAt={setViewing}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}
