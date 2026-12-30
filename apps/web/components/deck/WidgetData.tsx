'use client';

import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronRight, ImagePlus, Loader2, Plus, X } from 'lucide-react';
import { WIDGET_PRESETS, isHexColor, type WidgetDataObject, type WidgetValue, type CompareData, type OptionsData, type PricingData, type PricingItem, type StepperData, type WidgetPreset } from '@pm-deck/shared';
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
  wrap,
  type = 'text',
  className,
}: {
  value: string | number;
  onCommit: (v: string) => void;
  label: string;
  placeholder?: string;
  multiline?: boolean;
  /** One line of words that may wrap: grows with them, Enter = done. */
  wrap?: boolean;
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
  return wrap ? (
    <textarea
      {...common}
      className={cls('field wd-wrap', className)}
      rows={1}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.shiftKey) return;
        e.preventDefault();
        e.currentTarget.blur();
      }}
    />
  ) : multiline ? (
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
  look,
  render,
}: {
  items: T[];
  set: (items: T[]) => void;
  make: () => T;
  max: number;
  addLabel: string;
  /** fold = a row that opens, its buttons on that line; line = one text per row. Unset = a card of fields. */
  look?: 'fold' | 'line';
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
        <div key={i} className={cls('wd-item', look && `is-${look}`)}>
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

// ---------- any interactive element with a data block ----------

/** "includesLabel" → "Includes label", "addOns" → "Add ons". */
const nice = (key: string) => {
  const t = key.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const singular = (key: string) => nice(key).replace(/ies$/, 'y').replace(/(ch|sh|x)es$/, '$1').replace(/([^s])s$/, '$1').toLowerCase();
/** What an item in a list is called: its first text. */
const itemTitle = (v: WidgetValue): string =>
  typeof v === 'object' && v && !Array.isArray(v) ? String(Object.values(v).find((x) => typeof x === 'string' && x && !isHexColor(x)) ?? '') : '';

/** One value (or list, or group) of a widget's data as fields. */
function DataField({ name, value, set, max }: { name: string; value: WidgetValue; set: (v: WidgetValue) => void; max: number }) {
  if (value === null) return null;
  if (typeof value === 'boolean')
    return (
      <label className="wd-inline">
        <span>{nice(name)}</span>
        <input type="checkbox" checked={value} onChange={(e) => set(e.target.checked)} />
      </label>
    );
  if (isHexColor(value))
    return (
      <label className="wd-color">
        <span>{nice(name)}</span>
        <input type="color" value={value.slice(0, 7)} onChange={(e) => set(e.target.value)} />
      </label>
    );
  if (typeof value === 'number')
    return (
      <label className="wd-field">
        <span>{nice(name)}</span>
        <F label={nice(name)} type="number" value={value} onCommit={(v) => Number.isFinite(Number(v)) && set(Number(v))} />
      </label>
    );
  if (typeof value === 'string')
    return (
      <label className="wd-field">
        <span>{nice(name)}</span>
        <F label={nice(name)} value={value} multiline={value.length > 44 || value.includes('\n')} onCommit={set} />
      </label>
    );
  if (Array.isArray(value)) {
    if (!value.length) return null;
    const plain = value.every((v) => typeof v !== 'object');
    return (
      <div className="wd-group">
        <span className="wd-sub">{nice(name)}</span>
        <List<{ v: WidgetValue }>
          items={value.map((v) => ({ v }))}
          max={max}
          look={plain ? 'line' : 'fold'}
          addLabel={`Add ${/^[aeiou]/.test(singular(name)) ? 'an' : 'a'} ${singular(name)}`}
          make={() => ({ v: structuredClone(value[value.length - 1]) })}
          set={(items) => set(items.map((x) => x.v))}
          render={(it, put, i) =>
            plain ? (
              isHexColor(it.v) ? (
                <input type="color" value={it.v.slice(0, 7)} aria-label={`${nice(name)} ${i + 1}`} onChange={(e) => put({ v: e.target.value })} />
              ) : (
                <F
                  label={`${nice(name)} ${i + 1}`}
                  value={it.v as string | number}
                  type={typeof it.v === 'number' ? 'number' : 'text'}
                  wrap={typeof it.v === 'string'}
                  onCommit={(v) => put({ v: typeof it.v === 'number' ? Number(v) || 0 : v })}
                />
              )
            ) : (
              <details className="wd-fold">
                <summary title={itemTitle(it.v) || undefined}>
                  <ChevronRight size={13} />
                  <span>{itemTitle(it.v) || `${nice(singular(name))} ${i + 1}`}</span>
                </summary>
                <DataGroup value={it.v as WidgetDataObject} set={(v) => put({ v })} />
              </details>
            )
          }
        />
      </div>
    );
  }
  return (
    <div className="wd-group">
      <span className="wd-sub">{nice(name)}</span>
      <DataGroup value={value} set={set} words={name === 'labels' || name === 'names'} />
    </div>
  );
}

/** `words`: the keys are the original words themselves (a drawing's labels), shown as they are. */
function DataGroup({ value, set, words }: { value: WidgetDataObject; set: (v: WidgetDataObject) => void; words?: boolean }) {
  return (
    <div className="wd-group">
      {Object.entries(value).map(([k, v]) =>
        words && typeof v === 'string' ? (
          <F key={k} label={k} value={v} onCommit={(x) => set({ ...value, [k]: x })} />
        ) : (
          <DataField key={k} name={k} value={v} max={24} set={(x) => set({ ...value, [k]: x })} />
        ),
      )}
    </div>
  );
}

/** Everything an interactive element shows (its data block), as a form: words, numbers, colors and lists. */
export function WidgetForm({ data, onChange }: { data: WidgetDataObject; onChange: (d: WidgetDataObject) => void }) {
  return (
    <div className="wd">
      <DataGroup value={data} set={onChange} />
    </div>
  );
}
