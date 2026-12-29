'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { BadgeCheck, ChevronLeft, ChevronRight, Copy, Loader2, Pencil, Plus, RotateCcw, Sparkles, Trash2, Undo2, Eye } from 'lucide-react';
import { canEditTemplate, slideType, slideTypeLabel, STARTER_TEMPLATE_IDS, type TemplateSummary } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { cameBack, deleteLater } from '@/lib/deleteLater';
import { useAuth } from '@/lib/auth';
import { confirmDialog, notify } from '@/lib/dialog';
import { startTemplate, useTemplates } from '@/lib/templates';
import { SideNav } from '@/components/app/SideNav';
import { fmtDate } from '@/components/app/ActivityLine';
import { useRoomLight } from '@/lib/useRoomLight';
import { previewDeck, TemplateSlide } from '@/components/templates/TemplatePreview';
import { NewTemplateDialog } from '@/components/templates/NewTemplateDialog';

/**
 * Templates library: COdesign's templates and each PM's own. A template is a look plus a design for each slide type
 * (title, section break, body, closing); new decks start from one, and a deck can switch to another (Look tab).
 */
export default function TemplatesPage() {
  const auth = useAuth();
  const canMake = auth.can('pm');
  const admin = auth.can('admin');
  const { templates, error, reload } = useTemplates();
  const [creating, setCreating] = useState<{ from?: string; ai?: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (id: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await fn();
    } catch (err) {
      void notify({ title: 'That didn’t work', message: (err as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const duplicate = (t: TemplateSummary) =>
    run(t.id, async () => {
      await api.createTemplate({ from: t.id, title: `${t.title} (copy)` });
      reload();
    });
  /** Starter templates an admin removed: they can be brought back. */
  const [removed, setRemoved] = useState<TemplateSummary[]>([]);
  const loadRemoved = useCallback(() => {
    if (admin)
      api
        .removedTemplates()
        .then(setRemoved)
        .catch(() => undefined);
  }, [admin]);
  useEffect(loadRemoved, [loadRemoved]);

  const remove = async (t: TemplateSummary) => {
    const starter = STARTER_TEMPLATE_IDS.includes(t.id);
    const message = starter
      ? 'Nobody can start a deck from it any more. Decks made from it keep their design, and an admin can bring it back from the bottom of this page.'
      : 'Decks made from it keep their design. You get 10 seconds to undo.';
    if (!(await confirmDialog({ title: `Remove the template “${t.title}”?`, message, confirmLabel: 'Remove template' }))) return;
    deleteLater({ kind: 'template', id: t.id, path: `/decks/${t.id}`, text: `Removed the template “${t.title}”`, onDone: starter ? loadRemoved : undefined });
  };
  const bringBack = (t: TemplateSummary) =>
    run(t.id, async () => {
      await api.restoreTemplate(t.id);
      cameBack('template', t.id);
      setRemoved((list) => list.filter((x) => x.id !== t.id));
      reload();
    });
  const setOfficial = (t: TemplateSummary, official: boolean) =>
    run(t.id, async () => {
      await api.setTemplateOfficial(t.id, official);
      reload();
    });

  const official = templates?.filter((t) => t.template?.official) ?? [];
  const drafts = templates?.filter((t) => !t.template?.official) ?? [];

  /** The template in the middle of the stage: the one picked, else the one new decks start from. */
  const [picked, setPicked] = useState<string | null>(null);
  const cur = templates?.find((t) => t.id === (picked ?? startTemplate(templates))) ?? templates?.[0];
  const [group, setGroup] = useState<'official' | 'drafts' | null>(null);
  const shown = group ?? (cur && !cur.template?.official ? 'drafts' : 'official');
  const list = shown === 'official' ? official : drafts;
  const at = Math.max(0, list.findIndex((t) => t === cur));
  const now = list[at];
  /** Which of its pages is shown: 0 = the title slide. */
  const [page, setPage] = useState(0);
  const pick = (id: string) => {
    setPicked(id);
    setPage(0);
  };
  const turn = (by: number) => list.length > 1 && pick(list[(at + by + list.length) % list.length].id);
  const swipe = useRef<number | null>(null);
  /** Places from the middle; with three or more the row goes round. */
  const place = (i: number) => {
    const n = list.length;
    if (n < 3) return i - at;
    const half = Math.floor(n / 2);
    return ((i - at + n + half) % n) - half;
  };

  // The light behind the page flows in the colors of the slide in front.
  const front = useMemo(() => (now ? previewDeck(now) : null), [now]);
  useRoomLight(front, front?.slides[page] ?? front?.slides[0]);

  const actions = (t: TemplateSummary) => {
    const editable = canMake && canEditTemplate(t, { id: auth.me.id, admin });
    if (busy === t.id) return <Loader2 size={18} className="spin" />;
    return (
      <>
        <Link href={`/decks/${t.id}`} className="icon-btn" title={editable ? 'Edit' : 'Open'} aria-label={editable ? 'Edit' : 'Open'}>
          {editable ? <Pencil size={17} /> : <Eye size={17} />}
        </Link>
        {canMake && (
          <button type="button" className="icon-btn" onClick={() => void duplicate(t)} title="Duplicate as your own template" aria-label="Duplicate">
            <Copy size={17} />
          </button>
        )}
        {admin && !STARTER_TEMPLATE_IDS.includes(t.id) && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => void setOfficial(t, !t.template?.official)}
            title={t.template?.official ? 'Back to draft' : 'Make it a COdesign template: everyone uses it, only admins change it'}
            aria-label={t.template?.official ? 'Back to draft' : 'Make it a COdesign template'}
          >
            {t.template?.official ? <Undo2 size={17} /> : <BadgeCheck size={17} />}
          </button>
        )}
        {editable && (
          <button type="button" className="icon-btn" onClick={() => void remove(t)} title="Remove" aria-label="Remove">
            <Trash2 size={17} />
          </button>
        )}
      </>
    );
  };

  return (
    <div className="app">
      <SideNav />
      <main className="page">
        <header className="page-head">
          <h1>Templates</h1>
          <div className="tabs" role="group" aria-label="Which templates">
            {(
              [
                ['official', 'COdesign', official.length],
                ['drafts', 'Drafts', drafts.length],
              ] as const
            ).map(([id, label, n]) => (
              <button
                key={id}
                type="button"
                className="tab"
                aria-pressed={shown === id}
                onClick={() => {
                  setGroup(id);
                  setPage(0);
                }}
              >
                {label} <em>{n}</em>
              </button>
            ))}
          </div>
          {canMake && (
            <div className="page-head-acts">
              <button type="button" className="tool-btn" onClick={() => setCreating({ from: (now ?? cur)?.id, ai: true })}>
                <Sparkles size={17} /> Design with AI
              </button>
              <button type="button" className="tool-btn" onClick={() => setCreating({ from: (now ?? cur)?.id })}>
                <Plus size={17} /> New template
              </button>
            </div>
          )}
        </header>

        {error && <p className="notice">{error}</p>}
        {templates === null && !error && <div className="gal-stage skeleton" />}
        {templates && !now && <p className="empty gal-empty">No drafts yet. Make one with “New template”, or save a deck as a template from its Look settings.</p>}
        {now && (
          <section
            className="gal"
            aria-label="Templates"
            onKeyDown={(e) => {
              const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
              if (by) (e.preventDefault(), turn(by));
            }}
          >
            <div
              className="gal-stage"
              onPointerDown={(e) => (swipe.current = e.clientX)}
              onPointerUp={(e) => {
                const by = swipe.current === null ? 0 : e.clientX - swipe.current;
                swipe.current = null;
                if (Math.abs(by) > 60) turn(by < 0 ? 1 : -1);
              }}
            >
              {list.map((t, i) => {
                const d = place(i);
                if (Math.abs(d) > 2) return null;
                return (
                  // A div, not a button: slides hold buttons of their own.
                  <div
                    key={t.id}
                    className={d === 0 ? 'gal-item on' : 'gal-item'}
                    style={{ '--d': d, '--far': Math.abs(d) } as CSSProperties}
                    role="button"
                    tabIndex={d === 0 ? -1 : 0}
                    aria-label={d === 0 ? t.title : `Show ${t.title}`}
                    onClick={() => d !== 0 && pick(t.id)}
                    onKeyDown={(e) => d !== 0 && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pick(t.id))}
                  >
                    <TemplateSlide tpl={t} page={d === 0 ? page : 0} />
                  </div>
                );
              })}
              {list.length > 1 && (
                <>
                  <button type="button" className="gal-turn" onClick={() => turn(-1)} aria-label="Previous template">
                    <ChevronLeft size={20} />
                  </button>
                  <button type="button" className="gal-turn is-next" onClick={() => turn(1)} aria-label="Next template">
                    <ChevronRight size={20} />
                  </button>
                </>
              )}
            </div>
            <div className="gal-bar">
              <small>
                {now.template?.official ? 'Changed' : now.createdById === auth.me.id ? 'Yours, changed' : `By ${now.createdBy}, changed`} {fmtDate(now.updatedAt)}
              </small>
              <div className="gal-pages tabs" role="group" aria-label="Its pages">
                {now.previews.map((s, i) => (
                  <button key={s.id} type="button" className="tab" aria-pressed={i === page} onClick={() => setPage(i)}>
                    {slideTypeLabel(slideType(s))}
                  </button>
                ))}
              </div>
              <div className="gal-tools">{actions(now)}</div>
            </div>
            <div className="gal-about" key={now.id} aria-live="polite">
              <h2>{now.title}</h2>
              {now.template?.description && <p>{now.template.description}</p>}
              {canMake && (
                <Link href={`/decks/new?template=${encodeURIComponent(now.id)}`} className="save-btn">
                  Start a deck
                </Link>
              )}
            </div>
          </section>
        )}
        {removed.length > 0 && (
          <section className="tlib-sec">
            <h2>Removed</h2>
            <ul className="tlib-removed">
              {removed.map((t) => (
                <li key={t.id}>
                  <span>
                    <strong>{t.title}</strong>
                    {t.template?.description && <small>{t.template.description}</small>}
                  </span>
                  <button type="button" className="tool-btn" onClick={() => void bringBack(t)} disabled={busy === t.id}>
                    {busy === t.id ? <Loader2 size={14} className="spin" /> : <RotateCcw size={14} />} Bring back
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      {creating && <NewTemplateDialog from={creating.from} ai={creating.ai} onClose={() => setCreating(null)} />}
    </div>
  );
}
