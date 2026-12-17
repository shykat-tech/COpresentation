'use client';

import { useState, type FormEvent } from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';
import type { BudgetSuggestion, Content, TextElement } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { cardProps } from '../cards';
import { useSlide } from '../context';
import { Art, Btn, Ico, T } from '../elements';
import { CoverMark } from './intro';

export function Sitemap() {
  const { get } = useSlide();
  const cols = (get<Content[]>('columns') ?? []) as Content[];
  return (
    <div className="b-sitemap">
      <T p="title" as="h2" className="display" />
      <div className="tree stagger">
        <T p="deco.root" as="div" className="tree-root" />
        <div className="tree-cols">
          {cols.map((c, i) => (
            <div key={i} className="tree-col" {...cardProps(c, `columns.${i}`)}>
              <T p={`columns.${i}.name`} as="h3" className="tree-node" />
              <ul>
                {((c.children as TextElement[]) ?? []).map((_, j) => (
                  <li key={j}>
                    <T p={`columns.${i}.children.${j}`} as="span" />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Workflow() {
  const { get } = useSlide();
  const phases = (get<Content[]>('phases') ?? []) as Content[];
  return (
    <div className="b-workflow">
      <T p="title" as="h2" className="display" />
      <div className="phases stagger">
        {phases.map((ph, i) => (
          <div key={i} className="phase" {...cardProps(ph, `phases.${i}`)}>
            <div className="chevron">
              <T p="deco.phaseNum" as="span" className="phase-num" vars={{ i: String(i + 1).padStart(2, '0') }} />
              <T p={`phases.${i}.name`} as="h3" className="phase-name" />
            </div>
            <ol>
              {((ph.steps as TextElement[]) ?? []).map((_, j) => (
                <li key={j}>
                  <T p={`phases.${i}.steps.${j}`} as="span" />
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TechStack() {
  const { get, update, editable } = useSlide();
  const items = (get<Content[]>('items') ?? []) as Content[];
  const add = () =>
    update('items', [
      ...items,
      {
        icon: { kind: 'icon', name: 'code' },
        name: { kind: 'text', role: 'subtitle', value: 'Technology' },
        desc: { kind: 'text', role: 'body', value: 'What it does for this project.' },
      },
    ]);
  return (
    <div className="b-tech">
      <div className="stagger tech-copy">
        <T p="eyebrow" className="eyebrow" />
        <T p="title" as="h2" className="display" />
        <T p="intro" className="lead" />
      </div>
      <div className="tech-list stagger">
        {items.map((_, i) => (
          <div key={i} className="tech-item" {...cardProps(items[i], `items.${i}`)}>
            <span className="tech-icon">
              <Ico p={`items.${i}.icon`} size={26} />
            </span>
            <div>
              <T p={`items.${i}.name`} as="h3" className="card-title" />
              <T p={`items.${i}.desc`} />
            </div>
            {editable && (
              <button
                type="button"
                className="tile-x card-x"
                aria-label="Remove item"
                onClick={(e) => {
                  e.stopPropagation();
                  update('items', items.filter((_, j) => j !== i));
                }}
              >
                <X size={12} />
              </button>
            )}
          </div>
        ))}
        {editable && (
          <button
            type="button"
            className="add-tile tech-add"
            onClick={(e) => {
              e.stopPropagation();
              add();
            }}
          >
            + Add item
          </button>
        )}
      </div>
    </div>
  );
}

const num = (el: unknown) => {
  const v = Number(String((el as TextElement | undefined)?.value ?? '0').replace(/[^\d.]/g, ''));
  return Number.isFinite(v) ? v : 0;
};
const fmt = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 0 });

/** Asks Claude for budget rows priced from COdesign's rate card; they land in the draft for the PM to edit. */
function BudgetAI({ onRows }: { onRows: (rows: BudgetSuggestion['rows'], note: string) => void }) {
  const { deck } = useSlide();
  const [open, setOpen] = useState(false);
  const [dayRate, setDayRate] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const rate = Number(dayRate.replace(/[^\d.]/g, ''));
      const out = await api.suggestBudget(deck.id, { dayRate: rate > 0 ? rate : undefined, note: note.trim() || undefined });
      onRows(out.rows, out.note);
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not get a budget. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="budget-ai" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="ghost-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Sparkles size={15} /> Suggest budget with AI
      </button>
      {open && (
        <form className="budget-ai-pop" onSubmit={run}>
          <p>
            Claude sizes the work from this deck's brief and scope, and prices it with COdesign's rate card. You can edit
            every row before saving.
          </p>
          <label>
            Day rate (BDT, optional)
            <input className="field" inputMode="numeric" value={dayRate} onChange={(e) => setDayRate(e.target.value)} placeholder="Use the rate card" />
          </label>
          <label>
            Instructions (optional)
            <input className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. keep it under 30 lakh, include a mobile app" />
          </label>
          {error && <span className="budget-ai-error">{error}</span>}
          <button type="submit" className="save-btn" disabled={busy}>
            {busy ? (
              <>
                <Loader2 size={14} className="spin" /> Working it out…
              </>
            ) : (
              'Fill the table'
            )}
          </button>
        </form>
      )}
    </div>
  );
}

export function Budget() {
  const { get, update, editable } = useSlide();
  const [aiNote, setAiNote] = useState<string | null>(null);
  const rows = (get<Content[]>('rows') ?? []) as Content[];
  const vat = Number(get<number>('vat') ?? 0);
  const currency = String(get<string>('currency') ?? 'BDT');
  const subtotal = rows.reduce((s, r) => s + num(r.cost), 0);
  const total = Math.round(subtotal * (1 + vat / 100));
  // Values for the table's {tokens} (deco texts: headings and totals).
  const sums = {
    currency,
    vat,
    subtotal: subtotal ? fmt(subtotal) : 'To be confirmed',
    total: subtotal ? fmt(total) : 'To be confirmed',
  };
  return (
    <div className="b-budget">
      <div className="budget-head">
        <T p="title" as="h2" className="display" />
        {editable && (
          <BudgetAI
            onRows={(list, note) => {
              const text = (value: string) => ({ kind: 'text' as const, role: 'body' as const, value });
              update(
                'rows',
                list.map((r) => ({ item: text(r.item), days: text(String(r.days)), cost: text(fmt(r.cost)) })),
              );
              update('totalDays', text(String(list.reduce((s, r) => s + r.days, 0))));
              setAiNote(note);
            }}
          />
        )}
      </div>
      {editable && aiNote && (
        <p className="budget-ai-note" onClick={(e) => e.stopPropagation()}>
          <Sparkles size={13} /> AI suggestion: {aiNote} Review the rows, then Save changes.
        </p>
      )}
      <table className="budget">
        <thead>
          <tr>
            <th>
              <T p="deco.colItem" as="span" />
            </th>
            <th>
              <T p="deco.colDays" as="span" />
            </th>
            <th>
              <T p="deco.colCost" as="span" vars={sums} />
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((_, i) => (
            <tr key={i}>
              <td>
                <T p={`rows.${i}.item`} as="span" />
              </td>
              <td>
                <T p={`rows.${i}.days`} as="span" />
              </td>
              <td>
                <T p={`rows.${i}.cost`} as="span" />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>
              <T p="deco.subtotalLabel" as="span" vars={sums} />
            </td>
            <td>
              <T p="totalDays" as="span" />
            </td>
            <td>
              <T p="deco.subtotal" as="span" vars={sums} />
            </td>
          </tr>
          <tr className="total">
            <td>
              <T p="deco.totalLabel" as="span" vars={sums} />
            </td>
            <td>
              <T p="deco.totalDays" as="span" />
            </td>
            <td>
              <T p="deco.total" as="span" vars={sums} />
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function Terms() {
  const { get } = useSlide();
  const items = (get<TextElement[]>('items') ?? []) as TextElement[];
  return (
    <div className="b-terms">
      <T p="title" as="h2" className="display" />
      <ul className="terms">
        {items.map((_, i) => (
          <li key={i}>
            <T p="deco.termNum" as="span" className="term-num" vars={{ i: String(i + 1).padStart(2, '0') }} />
            <T p={`items.${i}`} as="span" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Contact() {
  return (
    <div className="b-contact">
      <div className="stagger contact-copy">
        <T p="title" as="h2" className="contact-title" />
        <ul className="contact-list">
          <li>
            <Ico p="deco.emailIcon" className="contact-ico" size={18} />
            <T p="email" as="span" />
          </li>
          <li>
            <Ico p="deco.phoneIcon" className="contact-ico" size={18} />
            <T p="phone" as="span" />
          </li>
          <li>
            <Ico p="deco.addressIcon" className="contact-ico" size={18} />
            <T p="address" as="span" />
          </li>
        </ul>
        <Btn p="cta" />
      </div>
      <div className="contact-art">
        <Art p="art" />
      </div>
      <CoverMark />
    </div>
  );
}
