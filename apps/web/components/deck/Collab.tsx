'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  presenceColor,
  REVIEW_LABEL,
  visibleSlides,
  type Deck,
  type DeckComment,
  type DeckReview,
  type LinkStats,
  type PresenceUser,
  type ReviewStatus,
  type ShareLink,
  type Slide,
} from '@pm-deck/shared';
import { api } from '@/lib/api';
import { deleteLater, useKept } from '@/lib/deleteLater';
import { getSupabase } from '@/lib/session';
import { cls } from './elements';
import { Thumb } from './Thumb';
import { confirmDialog } from '@/lib/dialog';

type Team = { id: string; name: string }[];

let teamCache: Promise<Team> | null = null;
/** Teammates' names, fetched once per tab (for @mentions and reviewers). */
export function useTeam(): Team {
  const [team, setTeam] = useState<Team>([]);
  useEffect(() => {
    teamCache ??= api.team().catch(() => []);
    teamCache.then(setTeam);
  }, []);
  return team;
}

const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });
};
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** Comment body with @mentions marked. */
function Body({ text, team }: { text: string; team: Team }) {
  const names = team.map((t) => t.name).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!names.length) return <>{text}</>;
  const re = new RegExp(`@(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    out.push(text.slice(last, m.index));
    out.push(
      <mark key={m.index} className="mention">
        {m[0]}
      </mark>,
    );
    last = (m.index ?? 0) + m[0].length;
  }
  out.push(text.slice(last));
  return <>{out}</>;
}

/** A text box that offers teammates after "@". */
function CommentInput({
  placeholder,
  team,
  onSend,
  autoFocus,
  busy,
}: {
  placeholder: string;
  team: Team;
  onSend: (body: string) => Promise<unknown> | void;
  autoFocus?: boolean;
  busy?: boolean;
}) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);
  const at = /(^|\s)@([\p{L}\p{N} ._-]{0,30})$/u.exec(text);
  const q = at?.[2].toLowerCase() ?? null;
  const hits = q !== null ? team.filter((t) => t.name.toLowerCase().startsWith(q.trim()) || t.name.toLowerCase().includes(q.trim())).slice(0, 5) : [];
  const send = async () => {
    const body = text.trim();
    if (!body) return;
    await onSend(body);
    setText('');
  };
  return (
    <div className="cmt-input">
      <textarea
        ref={ref}
        rows={2}
        value={text}
        autoFocus={autoFocus}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter' && !e.shiftKey && !hits.length) {
            e.preventDefault();
            void send();
          }
          if (e.key === 'Enter' && hits.length) {
            e.preventDefault();
            setText(text.replace(/@[^@]*$/, `@${hits[0].name} `));
          }
        }}
      />
      <button type="button" className="cmt-send" onClick={send} disabled={!text.trim() || busy} aria-label="Send">
        {busy ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
      </button>
      {hits.length > 0 && (
        <div className="cmt-mentions" role="listbox">
          {hits.map((t) => (
            <button
              key={t.id}
              type="button"
              role="option"
              aria-selected={false}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setText(text.replace(/@[^@]*$/, `@${t.name} `));
                ref.current?.focus();
              }}
            >
              <span className="cmt-avatar">{initials(t.name)}</span> {t.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Comments: state ----------

export function useComments(deckId: string, on: boolean) {
  const [all, setItems] = useState<DeckComment[] | null>(null);
  const kept = useKept('comment', all);
  // Replies go with their comment.
  const items = useMemo(() => kept?.filter((c) => !c.parentId || kept.some((x) => x.id === c.parentId)) ?? null, [kept]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      api
        .listComments(deckId)
        .then((c) => {
          setItems(c);
          setError(null);
        })
        .catch((e) => setError((e as Error).message)),
    [deckId],
  );
  useEffect(() => {
    load();
  }, [load]);
  // While the panel is open, pick up teammates' comments.
  useEffect(() => {
    if (!on) return;
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [on, load]);
  const add = async (input: Parameters<typeof api.addComment>[1]) => {
    const c = await api.addComment(deckId, input);
    setItems((l) => [...(l ?? []), c]);
    return c;
  };
  const patch = async (id: string, p: { resolved?: boolean }) => {
    const c = await api.updateComment(deckId, id, p);
    setItems((l) => (l ?? []).map((x) => (x.id === id ? c : x)));
  };
  const remove = (id: string) =>
    deleteLater({
      kind: 'comment',
      id,
      path: `/decks/${encodeURIComponent(deckId)}/comments/${id}`,
      text: all?.some((c) => c.parentId === id) ? 'Deleted the comment and its replies' : 'Deleted the comment',
      onDone: load,
    });
  return { items, error, add, patch, remove, reload: load };
}
export type CommentsState = ReturnType<typeof useComments>;

// ---------- Comments: side panel ----------

export function CommentsPanel({
  deck,
  slide,
  state,
  me,
  active,
  onActive,
  onGoTo,
  onClose,
}: {
  deck: Deck;
  slide: Slide;
  state: CommentsState;
  me: { id: string; name: string };
  /** Thread open / highlighted (its pin glows). */
  active: string | null;
  onActive: (id: string | null) => void;
  onGoTo: (slideId: string) => void;
  onClose: () => void;
}) {
  const team = useTeam();
  const [scope, setScope] = useState<'slide' | 'all'>('slide');
  const [showResolved, setShowResolved] = useState(false);
  const [busy, setBusy] = useState(false);
  const roots = (state.items ?? []).filter(
    (c) => !c.parentId && (scope === 'all' || c.slideId === slide.id) && (showResolved || !c.resolved),
  );
  const replies = (id: string) => (state.items ?? []).filter((c) => c.parentId === id);
  const slideNo = new Map(deck.slides.map((s, i) => [s.id, `${i + 1} · ${s.label}`]));
  const pinNo = usePinNumbers(state.items ?? [], slide.id);
  const send = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="panel panel-right cmt-panel" aria-label="Comments">
      <header className="panel-head">
        <span className="panel-kicker">Comments</span>
        <strong>{scope === 'slide' ? slide.label : 'All slides'}</strong>
        <button type="button" className="icon-btn cmt-close" onClick={onClose} aria-label="Close comments">
          <X size={16} />
        </button>
      </header>
      <div className="cmt-tools">
        <div className="seg" style={{ ['--cols' as string]: 2 }}>
          <button type="button" className={cls(scope === 'slide' && 'on')} onClick={() => setScope('slide')}>
            This slide
          </button>
          <button type="button" className={cls(scope === 'all' && 'on')} onClick={() => setScope('all')}>
            All slides
          </button>
        </div>
        <label className="pop-check">
          <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} /> Show resolved
        </label>
      </div>
      <p className="cmt-hint">Click anywhere on the slide to pin a comment there. Type @ to mention a teammate.</p>
      {scope === 'slide' && (
        <CommentInput
          placeholder="Comment on this slide…"
          team={team}
          busy={busy}
          onSend={(body) => send(() => state.add({ slideId: slide.id, body }))}
        />
      )}
      {state.error && <p className="notice">{state.error}</p>}
      <div className="cmt-list">
        {state.items === null && <p className="cmt-empty">Loading…</p>}
        {state.items && roots.length === 0 && <p className="cmt-empty">No comments {scope === 'slide' ? 'on this slide' : 'yet'}.</p>}
        {roots.map((c) => (
          <article
            key={c.id}
            className={cls('cmt-thread', active === c.id && 'on', c.resolved && 'is-resolved')}
            onClick={() => {
              onActive(c.id);
              if (c.slideId !== slide.id) onGoTo(c.slideId);
            }}
          >
            {scope === 'all' && <div className="cmt-slide">{slideNo.get(c.slideId) ?? 'Removed slide'}</div>}
            <CommentRow c={c} team={team} pin={pinNo.get(c.id)} mine={c.authorId === me.id || c.author === me.name} onDelete={() => state.remove(c.id)} />
            {replies(c.id).map((r) => (
              <CommentRow key={r.id} c={r} team={team} reply mine={r.authorId === me.id || r.author === me.name} onDelete={() => state.remove(r.id)} />
            ))}
            <div className="cmt-thread-acts">
              <button
                type="button"
                className={cls('tool-btn', c.resolved && 'on')}
                onClick={(e) => {
                  e.stopPropagation();
                  void state.patch(c.id, { resolved: !c.resolved });
                }}
              >
                {c.resolved ? <RotateCcw size={13} /> : <CheckCircle2 size={13} />} {c.resolved ? 'Reopen' : 'Resolve'}
              </button>
            </div>
            {active === c.id && !c.resolved && (
              <div onClick={(e) => e.stopPropagation()}>
                <CommentInput
                  placeholder="Reply…"
                  team={team}
                  busy={busy}
                  autoFocus
                  onSend={(body) => send(() => state.add({ slideId: c.slideId, body, parentId: c.id }))}
                />
              </div>
            )}
          </article>
        ))}
      </div>
    </aside>
  );
}

function CommentRow({
  c,
  team,
  reply,
  pin,
  mine,
  onDelete,
}: {
  c: DeckComment;
  team: Team;
  reply?: boolean;
  pin?: number;
  mine: boolean;
  onDelete: () => void;
}) {
  return (
    <div className={cls('cmt-row', reply && 'is-reply')}>
      <span className="cmt-avatar">{initials(c.author)}</span>
      <div className="cmt-main">
        <div className="cmt-meta">
          <strong>{c.author}</strong>
          <span>{ago(c.createdAt)}</span>
          {pin !== undefined && <span className="cmt-pin-no">#{pin}</span>}
          {mine && (
            <button
              type="button"
              className="cmt-del"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              aria-label="Delete comment"
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
        <p>
          <Body text={c.body} team={team} />
        </p>
      </div>
    </div>
  );
}

/** Pinned threads on a slide, numbered in order. */
function usePinNumbers(items: DeckComment[], slideId: string) {
  return useMemo(() => {
    const m = new Map<string, number>();
    items.filter((c) => !c.parentId && c.slideId === slideId && c.x !== undefined).forEach((c, i) => m.set(c.id, i + 1));
    return m;
  }, [items, slideId]);
}

// ---------- Comments: pins over the slide ----------

/** Over the slide while commenting: pins of open threads, and a click drops a new one. */
export function CommentLayer({
  slide,
  state,
  active,
  onActive,
}: {
  slide: Slide;
  state: CommentsState;
  active: string | null;
  onActive: (id: string | null) => void;
}) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const layer = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<{ x: number; y: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const team = useTeam();
  useEffect(() => setHost(document.querySelector<HTMLElement>('.stage-frame')), []);
  // Follow the slide (it moves with zoom, scrolling and the panels).
  useEffect(() => {
    if (!host) return;
    let raf = 0;
    const tick = () => {
      const s = host.querySelector<HTMLElement>('.stage .slide');
      const l = layer.current;
      if (s && l) {
        const h = host.getBoundingClientRect();
        const r = s.getBoundingClientRect();
        l.style.left = `${r.left - h.left}px`;
        l.style.top = `${r.top - h.top}px`;
        l.style.width = `${r.width}px`;
        l.style.height = `${r.height}px`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [host]);
  useEffect(() => setDraft(null), [slide.id]);
  const pins = (state.items ?? []).filter((c) => !c.parentId && c.slideId === slide.id && c.x !== undefined && !c.resolved);
  const nums = usePinNumbers(state.items ?? [], slide.id);
  if (!host) return null;
  return createPortal(
    <div
      ref={layer}
      className="cmt-layer"
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        setDraft({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
        onActive(null);
      }}
    >
      {pins.map((c) => (
        <button
          key={c.id}
          type="button"
          className={cls('cmt-pin', active === c.id && 'on')}
          style={{ left: `${c.x}%`, top: `${c.y}%` }}
          onClick={() => onActive(active === c.id ? null : c.id)}
          title={`${c.author}: ${c.body.slice(0, 80)}`}
        >
          {nums.get(c.id)}
        </button>
      ))}
      {draft && (
        <div className="cmt-draft" style={{ left: `${draft.x}%`, top: `${draft.y}%` }} onClick={(e) => e.stopPropagation()}>
          <span className="cmt-pin on">+</span>
          <div className="cmt-draft-box">
            <CommentInput
              placeholder="Add a comment here…"
              team={team}
              busy={busy}
              autoFocus
              onSend={async (body) => {
                setBusy(true);
                try {
                  const c = await state.add({ slideId: slide.id, body, x: draft.x, y: draft.y });
                  setDraft(null);
                  onActive(c.id);
                } finally {
                  setBusy(false);
                }
              }}
            />
            <button type="button" className="cmt-draft-x" onClick={() => setDraft(null)} aria-label="Cancel">
              <X size={13} />
            </button>
          </div>
        </div>
      )}
    </div>,
    host,
  );
}

// ---------- Review / approval ----------

const NEXT: Record<ReviewStatus, { to: ReviewStatus; label: string }[]> = {
  draft: [{ to: 'review', label: 'Ask for review' }],
  review: [
    { to: 'approved', label: 'Approve' },
    { to: 'changes', label: 'Ask for changes' },
    { to: 'draft', label: 'Back to draft' },
  ],
  changes: [
    { to: 'review', label: 'Ask for review again' },
    { to: 'draft', label: 'Back to draft' },
  ],
  approved: [
    { to: 'review', label: 'Reopen review' },
    { to: 'draft', label: 'Back to draft' },
  ],
};

export function ReviewControl({
  review,
  me,
  readOnly,
  onChange,
}: {
  review: DeckReview | undefined;
  me: { id: string; name: string };
  readOnly: boolean;
  onChange: (r: DeckReview) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reviewer, setReviewer] = useState(review?.reviewer ?? '');
  const team = useTeam();
  const status = review?.status ?? 'draft';
  const set = (to: ReviewStatus) => {
    onChange({
      status: to,
      by: me.name,
      byId: me.id,
      at: new Date().toISOString(),
      ...(to === 'review' && reviewer ? { reviewer } : review?.reviewer && to !== 'draft' ? { reviewer: review.reviewer } : {}),
    });
    setOpen(false);
  };
  return (
    <div className="dl-menu">
      <button
        type="button"
        className={cls('review-pill', `is-${status}`)}
        onClick={() => !readOnly && setOpen((o) => !o)}
        title={review?.by ? `${REVIEW_LABEL[status]} · ${review.by}${review.at ? `, ${ago(review.at)}` : ''}` : 'Review status'}
      >
        <span className="review-dot" />
        {REVIEW_LABEL[status]}
        {status === 'review' && review?.reviewer && <em>· {review.reviewer}</em>}
        {!readOnly && <ChevronDown size={13} />}
      </button>
      {open && (
        <>
          <div className="dl-scrim" onPointerDown={() => setOpen(false)} />
          <div className="dl-pop review-pop" role="menu">
            {review?.by && (
              <p className="review-who">
                {REVIEW_LABEL[status]} by {review.by}
                {review.at && ` · ${ago(review.at)}`}
              </p>
            )}
            {NEXT[status].some((n) => n.to === 'review') && (
              <label className="review-ask">
                <span>Reviewer</span>
                <select className="field" value={reviewer} onChange={(e) => setReviewer(e.target.value)}>
                  <option value="">Anyone on the team</option>
                  {team
                    .filter((t) => t.id !== me.id)
                    .map((t) => (
                      <option key={t.id} value={t.name}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {NEXT[status].map((n) => (
              <button key={n.to} type="button" role="menuitem" onClick={() => set(n.to)}>
                <strong>
                  {n.to === 'approved' && <Check size={14} />} {n.label}
                </strong>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ---------- Share links + viewer analytics ----------

const dur = (ms: number) => {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
};

/** The deck's first shown slide, as the client opens it, over the dialog's whole side. */
function SharePreview({ deck }: { deck: Deck }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const shown = useMemo(() => visibleSlides(deck), [deck]);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  return (
    <aside className="share-side">
      <div className="share-cover" ref={box}>
        {width > 0 && shown[0] && <Thumb deck={deck} slide={shown[0]} visible={shown} number={1} width={width} eager />}
      </div>
      <div className="share-sees">
        <strong>What the client sees</strong>
        <p>
          {shown.length} slide{shown.length === 1 ? '' : 's'}, in any browser, always the latest version. Notes, comments and hidden slides stay with you.
        </p>
      </div>
    </aside>
  );
}

export function ShareDialog({ deck, onClose, readOnly }: { deck: Deck; onClose: () => void; readOnly: boolean }) {
  const [allLinks, setLinks] = useState<ShareLink[] | null>(null);
  const links = useKept('link', allLinks);
  const [error, setError] = useState<string | null>(null);
  /** Who the next link is for: the client's team for the deck's first link, then empty, so no two links share a name by accident. */
  const [label, setLabel] = useState('');
  const labelRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [stats, setStats] = useState<LinkStats | null>(null);
  const url = (l: ShareLink) => `${window.location.origin}/p/${l.token}`;
  useEffect(() => {
    api
      .listLinks(deck.id)
      .then((list) => {
        setLinks(list);
        if (!list.length) setLabel((cur) => cur || `${deck.client.name} team`);
      })
      .catch((e) => setError((e as Error).message));
  }, [deck.id, deck.client.name]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const copy = async (l: ShareLink) => {
    try {
      await navigator.clipboard.writeText(url(l));
      setError(null);
      setCopied(l.id);
      setTimeout(() => setCopied((c) => (c === l.id ? null : c)), 2500);
    } catch {
      setError('The browser didn’t allow copying. Select the address and copy it yourself.');
    }
  };
  const turn = async (l: ShareLink) => {
    try {
      const n = await api.updateLink(deck.id, l.id, { active: !l.active });
      setLinks((x) => (x ?? []).map((y) => (y.id === l.id ? { ...y, ...n, views: y.views, lastViewAt: y.lastViewAt } : y)));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const create = async () => {
    const name = label.trim();
    if (!name || busy) return;
    setBusy(true);
    setError(null);
    try {
      const l = await api.createLink(deck.id, name);
      setLinks((x) => [l, ...(x ?? [])]);
      setLabel('');
      labelRef.current?.focus();
      await copy(l);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal share-dialog" role="dialog" aria-modal="true" aria-labelledby="share-title">
        <SharePreview deck={deck} />
        <div className="share-pane">
          <header className="share-head">
            {stats && (
              <button type="button" className="icon-btn" onClick={() => setStats(null)} aria-label="Back to the links">
                <ArrowLeft size={18} />
              </button>
            )}
            <div>
              <h2 id="share-title">{stats ? stats.link.label : 'Share with the client'}</h2>
              <p>{stats ? 'Who opened this link, and the time on each slide.' : 'One link per reader shows you who read what.'}</p>
            </div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </header>
          <div className="share-body">
            {error && (
              <p className="notice" role="alert">
                {error}
              </p>
            )}
            {stats ? (
              <StatsView stats={stats} />
            ) : (
              <>
                {!readOnly && (
                  <form
                    className="share-new"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void create();
                    }}
                  >
                    <label htmlFor="share-for">Who is it for?</label>
                    <div className="share-field">
                      <input
                        id="share-for"
                        ref={labelRef}
                        value={label}
                        onChange={(e) => setLabel(e.target.value)}
                        placeholder="CEO, marketing team…"
                        autoComplete="off"
                      />
                      <button type="submit" className="primary-btn" disabled={busy || !label.trim()}>
                        {busy ? <Loader2 size={15} className="spin" /> : <Plus size={15} />} Create link
                      </button>
                    </div>
                  </form>
                )}
                <ul className="share-list">
                  {links === null && !error && <li className="share-none">Loading…</li>}
                  {links?.length === 0 && <li className="share-none">No links yet.</li>}
                  {links?.map((l) => (
                    <li key={l.id} className={cls('share-link', !l.active && 'is-off', copied === l.id && 'is-copied')}>
                      <div className="share-who">
                        <div>
                          <strong>{l.label}</strong>
                          <span>
                            {!l.active && 'Switched off · '}
                            {l.views ? `${l.views} visit${l.views > 1 ? 's' : ''}` : 'Not opened yet'}
                            {l.lastViewAt && ` · last opened ${ago(l.lastViewAt)}`}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => api.linkStats(deck.id, l.id).then(setStats, (e) => setError((e as Error).message))}
                          title="Who read it"
                          aria-label={`Who read “${l.label}”`}
                        >
                          <BarChart3 size={16} />
                        </button>
                        <a className="icon-btn" href={url(l)} target="_blank" rel="noreferrer" title="Open as the client sees it" aria-label="Open as the client sees it">
                          <ExternalLink size={16} />
                        </a>
                        {!readOnly && (
                          <>
                            <button
                              type="button"
                              className="icon-btn"
                              onClick={async () => {
                                if (!(await confirmDialog({ title: `Delete the link “${l.label}”?`, message: 'It stops working for anyone who has it, and its viewing stats are removed. You get 10 seconds to undo.', confirmLabel: 'Delete link' }))) return;
                                deleteLater({ kind: 'link', id: l.id, path: `/decks/${encodeURIComponent(deck.id)}/links/${l.id}`, text: `Deleted the link “${l.label}”` });
                              }}
                              title="Delete link"
                              aria-label="Delete link"
                            >
                              <Trash2 size={16} />
                            </button>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={l.active}
                              className={cls('switch', l.active && 'on')}
                              onClick={() => void turn(l)}
                              title={l.active ? 'On: anyone with the link can open it' : 'Off: the link says it’s no longer active'}
                              aria-label={`Link for ${l.label}`}
                            >
                              <i />
                            </button>
                          </>
                        )}
                      </div>
                      <div className="share-url">
                        <span>{url(l).replace(/^https?:\/\//, '')}</span>
                        <button type="button" onClick={() => void copy(l)}>
                          {copied === l.id ? <Check size={15} /> : <Copy size={15} />} {copied === l.id ? 'Copied' : 'Copy link'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatsView({ stats }: { stats: LinkStats }) {
  const max = Math.max(1, ...stats.slides.map((s) => s.ms));
  return (
    <div className="lstats">
      <div className="lstats-kpis">
        <div>
          <strong>{stats.visits}</strong>
          <span>visits</span>
        </div>
        <div>
          <strong>{dur(stats.totalMs)}</strong>
          <span>watched in all</span>
        </div>
        <div>
          <strong>{stats.visits ? dur(stats.totalMs / stats.visits) : '–'}</strong>
          <span>per visit</span>
        </div>
      </div>
      {stats.slides.length > 0 && (
        <>
          <h3>Time on each slide</h3>
          <ul className="lstats-bars">
            {stats.slides.map((s) => (
              <li key={s.slideId}>
                <span className="lstats-label">{s.label}</span>
                <span className="lstats-bar">
                  <span style={{ width: `${(s.ms / max) * 100}%` }} />
                </span>
                <span className="lstats-val">
                  {dur(s.ms)} · {s.visits} visit{s.visits > 1 ? 's' : ''}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {stats.recent.length > 0 && (
        <>
          <h3>Visits</h3>
          <ul className="lstats-visits">
            {stats.recent.map((r) => (
              <li key={r.session}>
                <span>{new Date(r.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                <span>
                  {dur(r.ms)} · {r.slides} slide{r.slides > 1 ? 's' : ''}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {stats.visits === 0 && <p className="cmt-empty">Nobody has opened this link yet.</p>}
    </div>
  );
}


// ---------- Live editing: presence + "a teammate saved" ----------

const TAB_SESSION = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `s${Math.random().toString(36).slice(2)}`;

export interface RemoteSave {
  by: string;
  session: string;
}

/**
 * Who else has this deck open (Supabase Realtime presence on channel `deck:<id>`), on which slide, and a broadcast
 * after each save so the other editors pull or merge the change. Nothing of the deck goes over the channel, only
 * names, slide ids and "saved". Off without Supabase (local mode).
 */
export function useDeckLive({
  deckId,
  me,
  slideId,
  path,
  onRemoteSave,
}: {
  deckId: string;
  me: { id: string; name: string };
  slideId?: string;
  path?: string | null;
  onRemoteSave: (r: RemoteSave) => void;
}) {
  const [peers, setPeers] = useState<PresenceUser[]>([]);
  const channel = useRef<RealtimeChannel | null>(null);
  const joined = useRef(false);
  const onSave = useRef(onRemoteSave);
  onSave.current = onRemoteSave;
  const state = useRef<PresenceUser>({ id: me.id, name: me.name, color: presenceColor(me.id), at: Date.now(), session: TAB_SESSION });

  useEffect(() => {
    const sb = getSupabase();
    if (!sb || !deckId) return;
    const ch = sb.channel(`deck:${deckId}`, { config: { presence: { key: TAB_SESSION }, broadcast: { self: false } } });
    channel.current = ch;
    ch.on('presence', { event: 'sync' }, () => {
      const all = Object.values(ch.presenceState<PresenceUser>()).flat();
      setPeers(all.filter((p) => p.session !== TAB_SESSION).sort((a, b) => a.at - b.at));
    })
      .on('broadcast', { event: 'saved' }, ({ payload }) => {
        const r = payload as RemoteSave;
        if (r?.session && r.session !== TAB_SESSION) onSave.current(r);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          joined.current = true;
          void ch.track(state.current);
        }
      });
    return () => {
      joined.current = false;
      channel.current = null;
      void sb.removeChannel(ch);
    };
  }, [deckId]);

  useEffect(() => {
    state.current = { ...state.current, name: me.name, slideId, path: path ?? undefined };
    if (joined.current) void channel.current?.track(state.current);
  }, [me.name, slideId, path]);

  const announceSave = useCallback(() => {
    if (!joined.current) return;
    void channel.current?.send({ type: 'broadcast', event: 'saved', payload: { by: me.name, session: TAB_SESSION } satisfies RemoteSave });
  }, [me.name]);

  return { peers, announceSave };
}

/** Avatars of the others with this deck open (top bar). */
export function PresenceAvatars({ peers, slides, onGoTo }: { peers: PresenceUser[]; slides: Slide[]; onGoTo: (id: string) => void }) {
  if (!peers.length) return null;
  const shown = peers.slice(0, 4);
  return (
    <div className="presence" aria-label={`${peers.length} other${peers.length > 1 ? 's' : ''} editing`}>
      {shown.map((p) => {
        const i = slides.findIndex((s) => s.id === p.slideId);
        return (
          <button
            key={p.session}
            type="button"
            className="presence-av"
            style={{ ['--pc' as string]: p.color }}
            title={`${p.name}${i >= 0 ? ` · slide ${i + 1}` : ''}: click to go there`}
            onClick={() => p.slideId && onGoTo(p.slideId)}
          >
            {initials(p.name)}
          </button>
        );
      })}
      {peers.length > shown.length && <span className="presence-more">+{peers.length - shown.length}</span>}
    </div>
  );
}

/** Over the canvas: who else is on this slide. */
export function SamePlaceNote({ peers, slideId }: { peers: PresenceUser[]; slideId?: string }) {
  const here = peers.filter((p) => p.slideId === slideId);
  if (!here.length) return null;
  const names = [...new Set(here.map((p) => p.name.split(' ')[0]))];
  return (
    <div className="same-place" role="status">
      {here.slice(0, 3).map((p) => (
        <span key={p.session} className="presence-av sm" style={{ ['--pc' as string]: p.color }}>
          {initials(p.name)}
        </span>
      ))}
      {names.join(', ')} {names.length > 1 ? 'are' : 'is'} also on this slide
    </div>
  );
}
