'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BadgeCheck, Copy, Loader2, Pencil, RotateCcw, Plus, Sparkles, Trash2 } from 'lucide-react';
import { canEditTemplate, STARTER_TEMPLATE_IDS, type TemplateSummary } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { cameBack, deleteLater } from '@/lib/deleteLater';
import { useAuth } from '@/lib/auth';
import { confirmDialog, notify } from '@/lib/dialog';
import { startTemplate, useTemplates } from '@/lib/templates';
import { SideNav } from '@/components/app/SideNav';
import { fmtDate } from '@/components/app/ActivityLine';
import { TemplatePreview } from '@/components/templates/TemplatePreview';
import { NewTemplateDialog } from '@/components/templates/NewTemplateDialog';

/**
 * Templates library: COdesign's templates and each PM's own. A template is a look plus a design for each slide type
 * (title, section break, body, closing); new decks start from one, and a deck can switch to another (Look tab).
 */
export default function TemplatesPage() {
  const router = useRouter();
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

  const card = (t: TemplateSummary) => {
    const editable = canMake && canEditTemplate(t, { id: auth.me.id, admin });
    const mine = !!t.createdById && t.createdById === auth.me.id;
    return (
      <article key={t.id} className="tlib-card">
        {/* Not a link: the closing slide holds links of its own (no <a> inside <a>). */}
        <div
          role="link"
          tabIndex={0}
          className="tlib-card-main"
          title={editable ? 'Edit this template' : 'Open this template'}
          onClick={() => router.push(`/decks/${t.id}`)}
          onKeyDown={(e) => e.key === 'Enter' && router.push(`/decks/${t.id}`)}
        >
          <TemplatePreview tpl={t} />
          <div className="tlib-card-info">
            <strong>
              {t.title}
              {t.template?.official && <em className="tpl-badge">COdesign</em>}
            </strong>
            {t.template?.description && <span>{t.template.description}</span>}
            <small>
              {t.template?.official ? 'Changed' : mine ? 'Yours ·' : `${t.createdBy} ·`} {fmtDate(t.updatedAt)}
            </small>
          </div>
        </div>
        <div className="tlib-card-acts">
          {canMake && (
            <Link href={`/decks/new?template=${encodeURIComponent(t.id)}`} className="save-btn">
              <Sparkles size={14} /> New deck
            </Link>
          )}
          {editable && (
            <Link href={`/decks/${t.id}`} className="tool-btn">
              <Pencil size={14} /> Edit
            </Link>
          )}
          <span className="tlib-card-gap" />
          {busy === t.id ? (
            <Loader2 size={15} className="spin" />
          ) : (
            <>
              {canMake && (
                <button type="button" className="icon-btn" onClick={() => void duplicate(t)} title="Duplicate as your own template" aria-label="Duplicate">
                  <Copy size={15} />
                </button>
              )}
              {admin && !STARTER_TEMPLATE_IDS.includes(t.id) && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void setOfficial(t, !t.template?.official)}
                  title={t.template?.official ? 'Make it a draft again' : 'Make it a COdesign template (only admins change it)'}
                  aria-label={t.template?.official ? 'Remove COdesign mark' : 'Mark as COdesign template'}
                  aria-pressed={!!t.template?.official}
                >
                  <BadgeCheck size={15} />
                </button>
              )}
              {editable && (
                <button type="button" className="icon-btn danger" onClick={() => void remove(t)} title="Remove template" aria-label={`Remove ${t.title}`}>
                  <Trash2 size={15} />
                </button>
              )}
            </>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="app">
      <SideNav />
      <main className="page">
        <header className="page-head">
          <div>
            <h1>Templates</h1>
            <p>
              A look and a design for each slide type: title, section break, body and closing. New decks start from one;
              a deck can switch template under Look.
            </p>
          </div>
          {canMake && (
            <div className="page-head-acts">
              <button type="button" className="tool-btn" onClick={() => setCreating({ from: startTemplate(templates), ai: true })}>
                <Sparkles size={15} /> Design with AI
              </button>
              <button type="button" className="present-btn" onClick={() => setCreating({ from: startTemplate(templates) })}>
                <Plus size={15} /> New template
              </button>
            </div>
          )}
        </header>

        {error && <p className="notice">{error}</p>}
        {templates === null && !error && (
          <div className="tlib-grid">
            {[0, 1, 2].map((i) => (
              <div key={i} className="tlib-card skeleton" />
            ))}
          </div>
        )}
        {official.length > 0 && (
          <section className="tlib-sec">
            <h2>COdesign templates</h2>
            <div className="tlib-grid">{official.map(card)}</div>
          </section>
        )}
        {templates && (
          <section className="tlib-sec">
            <h2>Drafts</h2>
            {drafts.length ? (
              <div className="tlib-grid">{drafts.map(card)}</div>
            ) : (
              <p className="empty">No drafts yet. Make one with “New template”, or save a deck as a template from its Look settings.</p>
            )}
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
