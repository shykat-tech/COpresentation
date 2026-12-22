'use client';

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Loader2, Plus, X } from 'lucide-react';
import { WIDGET_PRESETS, type CompareData, type OptionsData, type PricingData, type PricingItem, type StepperData, type WidgetPreset } from '@pm-deck/shared';
import { imageSrc, pickImage } from '@/lib/images';
import { cls } from './elements';

/**
 * A built-in widget's data, edited in the right panel ("Selected"). Fields commit when they lose focus (or Enter), so
 * the widget redraws once per change rather than on every key.
 */
export function PresetEditor({ preset, onChange }: { preset: WidgetPreset; onChange: (p: WidgetPreset) => void }) {
  switch (preset.kind) {
    case 'pricing':
      return <PricingEditor data={preset.data} set={(data) => onChange({ kind: 'pricing', data })} />;
    case 'stepper':
      return <StepperEditor data={preset.data} set={(data) => onChange({ kind: 'stepper', data })} />;
    case 'compare':
      return <CompareEditor data={preset.data} set={(data) => onChange({ kind: 'compare', data })} />;
    case 'options':
      return <OptionsEditor data={preset.data} set={(data) => onChange({ kind: 'options', data })} />;
  }
}

export const presetLabel = (p: WidgetPreset) => WIDGET_PRESETS.find((w) => w.kind === p.kind)?.label ?? 'Interactive';

/** A text field that commits on blur / Enter. */
function F({
  value,
  onCommit,
  label,
  placeholder,
  multiline,
  type = 'text',
  className,
}: {
  value: string | number;
  onCommit: (v: string) => void;
  label: string;
  placeholder?: string;
  multiline?: boolean;
  type?: 'text' | 'number';
  className?: string;
}) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const commit = () => v !== String(value) && onCommit(v);
  const common = {
    className: cls('field', className),
    value: v,
    'aria-label': label,
    title: label,
    placeholder: placeholder ?? label,
    onBlur: commit,
  };
  return multiline ? (
    <textarea {...common} rows={2} onChange={(e) => setV(e.target.value)} />
  ) : (
    <input
      {...common}
      type={type}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
    />
  );
}

/** A list of items with add / remove / move. */
function List<T>({
  items,
  set,
  make,
  max,
  addLabel,
  render,
}: {
  items: T[];
  set: (items: T[]) => void;
  make: () => T;
  max: number;
  addLabel: string;
  render: (it: T, put: (patch: Partial<T>) => void, i: number) => React.ReactNode;
}) {
  const move = (i: number, d: number) => {
    const next = [...items];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x);
    set(next);
  };
  return (
    <div className="wd-list">
      {items.map((it, i) => (
        <div key={i} className="wd-item">
          <div className="wd-item-body">{render(it, (patch) => set(items.map((x, j) => (j === i ? { ...x, ...patch } : x))), i)}</div>
          <div className="wd-item-acts">
            <button type="button" className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
              <ArrowUp size={12} />
            </button>
            <button type="button" className="icon-btn" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label="Move down">
              <ArrowDown size={12} />
            </button>
            <button type="button" className="icon-btn" onClick={() => set(items.filter((_, j) => j !== i))} disabled={items.length <= 1} aria-label="Remove">
              <X size={12} />
            </button>
          </div>
        </div>
      ))}
      {items.length < max && (
        <button type="button" className="tool-btn wide" onClick={() => set([...items, make()])}>
          <Plus size={13} /> {addLabel}
        </button>
      )}
    </div>
  );
}

function PricingEditor({ data, set }: { data: PricingData; set: (d: PricingData) => void }) {
  const put = (patch: Partial<PricingData>) => set({ ...data, ...patch });
  return (
    <div className="wd">
      <F label="Title" value={data.title} onCommit={(title) => put({ title })} />
      <div className="wd-row3">
        <F label="Currency" value={data.currency} onCommit={(currency) => put({ currency })} placeholder="৳" />
        <F label="VAT %" type="number" value={data.vat} onCommit={(v) => put({ vat: Math.max(0, Math.min(100, Number(v) || 0)) })} />
        <F label="Per (empty = one-off)" value={data.period} onCommit={(period) => put({ period })} placeholder="per month" />
      </div>
      <span className="wd-sub">Parts · ticked = on when the slide opens</span>
      <List<PricingItem>
        items={data.items}
        max={20}
        addLabel="Add a part"
        make={() => ({ label: 'New part', price: 100000, on: false })}
        set={(items) => put({ items })}
        render={(it, p) => (
          <>
            <div className="wd-row2">
              <F label="Part" value={it.label} onCommit={(label) => p({ label })} />
              <F label="Price" type="number" value={it.price} onCommit={(v) => p({ price: Math.max(0, Number(v) || 0) })} />
            </div>
            <F label="Note" value={it.note ?? ''} onCommit={(note) => p({ note: note || undefined })} placeholder="Note (optional)" />
            <div className="wd-checks">
              <label>
                <input type="checkbox" checked={it.on || !!it.fixed} disabled={!!it.fixed} onChange={(e) => p({ on: e.target.checked })} /> Ticked
              </label>
              <label>
                <input type="checkbox" checked={!!it.fixed} onChange={(e) => p({ fixed: e.target.checked || undefined, on: e.target.checked || it.on })} /> Always included
              </label>
            </div>
          </>
        )}
      />
    </div>
  );
}

function StepperEditor({ data, set }: { data: StepperData; set: (d: StepperData) => void }) {
  return (
    <div className="wd">
      <label className="wd-inline">
        <span>Plays by itself</span>
        <select className="field" value={data.auto} onChange={(e) => set({ ...data, auto: Number(e.target.value) })}>
          <option value={0}>No, on click</option>
          {[3, 4, 5, 6, 8, 10].map((s) => (
            <option key={s} value={s}>
              Every {s} s
            </option>
          ))}
        </select>
      </label>
      <span className="wd-sub">Steps</span>
      <List
        items={data.steps}
        max={12}
        addLabel="Add a step"
        make={() => ({ title: 'New step', body: 'What happens in this step.' })}
        set={(steps) => set({ ...data, steps })}
        render={(it, p) => (
          <>
            <F label="Step" value={it.title} onCommit={(title) => p({ title })} />
            <F label="What happens" value={it.body} onCommit={(body) => p({ body })} multiline />
          </>
        )}
      />
    </div>
  );
}

function CompareEditor({ data, set }: { data: CompareData; set: (d: CompareData) => void }) {
  const put = (patch: Partial<CompareData>) => set({ ...data, ...patch });
  return (
    <div className="wd">
      <F label="Title" value={data.title} onCommit={(title) => put({ title })} />
      <div className="wd-row2">
        <F label="First option" value={data.a} onCommit={(a) => put({ a })} />
        <F label="Second option" value={data.b} onCommit={(b) => put({ b })} />
      </div>
      <label className="wd-inline">
        <span>Shows first</span>
        <select className="field" value={data.start} onChange={(e) => put({ start: e.target.value === 'b' ? 'b' : 'a' })}>
          <option value="a">{data.a || 'First'}</option>
          <option value="b">{data.b || 'Second'}</option>
        </select>
      </label>
      <span className="wd-sub">Rows · a value for each option</span>
      <List
        items={data.rows}
        max={14}
        addLabel="Add a row"
        make={() => ({ label: 'New row', a: '—', b: '—' })}
        set={(rows) => put({ rows })}
        render={(it, p) => (
          <>
            <F label="Row" value={it.label} onCommit={(label) => p({ label })} />
            <div className="wd-row2">
              <F label={data.a || 'First'} value={it.a} onCommit={(a) => p({ a })} />
              <F label={data.b || 'Second'} value={it.b} onCommit={(b) => p({ b })} />
            </div>
          </>
        )}
      />
    </div>
  );
}

function OptionsEditor({ data, set }: { data: OptionsData; set: (d: OptionsData) => void }) {
  const [busy, setBusy] = useState<number | null>(null);
  return (
    <div className="wd">
      <F label="Title" value={data.title} onCommit={(title) => set({ ...data, title })} />
      <span className="wd-sub">Options · a picture or a color each</span>
      <List
        items={data.options}
        max={8}
        addLabel="Add an option"
        make={() => ({ label: 'New', title: 'A new option', body: 'What makes it different.', image: '', color: '#6b7280' })}
        set={(options) => set({ ...data, options })}
        render={(it, p, i) => (
          <>
            <div className="wd-row2">
              <F label="Tab" value={it.label} onCommit={(label) => p({ label })} />
              <span className="wd-pic">
                <input type="color" value={it.color} onChange={(e) => p({ color: e.target.value })} aria-label="Color" title="Color (behind the picture, and the tab's dot)" />
                <button
                  type="button"
                  className={cls('tool-btn', it.image && 'on')}
                  disabled={busy !== null}
                  title={it.image ? 'Replace the picture' : 'Add a picture'}
                  onClick={() =>
                    void pickImage().then(async (f) => {
                      if (!f) return;
                      setBusy(i);
                      try {
                        p({ image: await imageSrc(f) });
                      } finally {
                        setBusy(null);
                      }
                    })
                  }
                >
                  {busy === i ? <Loader2 size={13} className="spin" /> : <ImagePlus size={13} />} {it.image ? 'Picture' : 'Add'}
                </button>
                {it.image && (
                  <button type="button" className="icon-btn" onClick={() => p({ image: '' })} aria-label="Remove the picture">
                    <X size={12} />
                  </button>
                )}
              </span>
            </div>
            <F label="Heading" value={it.title} onCommit={(title) => p({ title })} />
            <F label="Words" value={it.body} onCommit={(body) => p({ body })} multiline />
          </>
        )}
      />
    </div>
  );
}
