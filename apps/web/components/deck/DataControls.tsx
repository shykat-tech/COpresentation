'use client';

import { useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AreaChart,
  BarChart3,
  BarChartHorizontal,
  ClipboardPaste,
  Columns3,
  Database,
  LineChart,
  Loader2,
  Minus,
  PieChart,
  Plus,
  Rows3,
  Settings2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import {
  embedInfo,
  type ChartElement,
  type ChartType,
  type DeckElement,
  type EmbedElement,
  type TableElement,
} from '@pm-deck/shared';
import { uploadVideo } from '@/lib/images';
import { cls } from './elements';
import { EffectColor, Pop, Range } from './EditBar';
import { seriesColor } from './dataElements';

// ---------- Table ----------

const LOOKS: { id: NonNullable<TableElement['look']>; label: string }[] = [
  { id: 'lines', label: 'Lines' },
  { id: 'grid', label: 'Grid' },
  { id: 'zebra', label: 'Stripes' },
  { id: 'cards', label: 'Cards' },
];

export function TableControls({ el, onChange }: { el: TableElement; onChange: (el: DeckElement) => void }) {
  const cols = Math.max(1, ...el.rows.map((r) => r.length));
  const set = (patch: Partial<TableElement>) => onChange({ ...el, ...patch });
  const rows = (fn: (r: string[][]) => string[][]) => set({ rows: fn(el.rows.map((r) => [...r, ...Array(cols - r.length).fill('')])) });
  const scale = el.scale ?? 1;
  return (
    <div className="editbar-controls">
      <span className="crop-hint">Double-click a cell to type · Tab moves on</span>
      <span className="seg-mini" role="group" aria-label="Rows">
        <button type="button" onClick={() => rows((r) => [...r, Array(cols).fill('')])} title="Add a row">
          <Rows3 size={13} /> <Plus size={11} />
        </button>
        <button type="button" disabled={el.rows.length < 2} onClick={() => rows((r) => r.slice(0, -1))} title="Remove the last row">
          <Rows3 size={13} /> <Minus size={11} />
        </button>
        <button type="button" disabled={cols >= 12} onClick={() => rows((r) => r.map((row) => [...row, '']))} title="Add a column">
          <Columns3 size={13} /> <Plus size={11} />
        </button>
        <button type="button" disabled={cols < 2} onClick={() => rows((r) => r.map((row) => row.slice(0, -1)))} title="Remove the last column">
          <Columns3 size={13} /> <Minus size={11} />
        </button>
      </span>
      <Pop icon={<Settings2 size={14} />} label="Table look" title="Look, header, text size" on={!!(el.look && el.look !== 'lines') || el.headCol || el.header === false}>
        <div className="pop-row">
          <span>Look</span>
          <div className="seg-mini">
            {LOOKS.map((l) => (
              <button key={l.id} type="button" className={cls((el.look ?? 'lines') === l.id && 'on')} onClick={() => set({ look: l.id })}>
                {l.label}
              </button>
            ))}
          </div>
        </div>
        <label className="pop-check">
          <input type="checkbox" checked={el.header !== false} onChange={(e) => set({ header: e.target.checked ? undefined : false })} />
          First row is a header
        </label>
        <label className="pop-check">
          <input type="checkbox" checked={!!el.headCol} onChange={(e) => set({ headCol: e.target.checked || undefined })} />
          First column is a header
        </label>
        <EffectColor label="Header" value={el.headFill} onChange={(headFill) => set({ headFill })} auto="Accent" />
        <Range
          label="Text size"
          value={scale}
          min={0.6}
          max={2}
          step={0.05}
          fmt={(v) => `${Math.round(v * 100)}%`}
          onChange={(v) => set({ scale: Math.abs(v - 1) < 0.01 ? undefined : v })}
        />
        <div className="pop-row">
          <span>Align</span>
          <div className="seg-mini">
            {(['left', 'center', 'right'] as const).map((a) => (
              <button key={a} type="button" className={cls((el.align ?? 'left') === a && 'on')} onClick={() => set({ align: a === 'left' ? undefined : a })} aria-label={`Align ${a}`}>
                {a === 'left' ? <AlignLeft size={13} /> : a === 'center' ? <AlignCenter size={13} /> : <AlignRight size={13} />}
              </button>
            ))}
          </div>
        </div>
      </Pop>
    </div>
  );
}

// ---------- Chart ----------

const TYPES: { id: ChartType; label: string; icon: React.ReactNode }[] = [
  { id: 'column', label: 'Columns', icon: <BarChart3 size={14} /> },
  { id: 'bar', label: 'Bars', icon: <BarChartHorizontal size={14} /> },
  { id: 'line', label: 'Line', icon: <LineChart size={14} /> },
  { id: 'area', label: 'Area', icon: <AreaChart size={14} /> },
  { id: 'donut', label: 'Donut', icon: <PieChart size={14} /> },
  { id: 'pie', label: 'Pie', icon: <PieChart size={14} /> },
];

/** Reads pasted spreadsheet cells (tab- or comma-separated): first row = series names, first column = labels. */
function parseTable(text: string): { labels: string[]; series: { name: string; values: number[] }[] } | null {
  const lines = text.trim().split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return null;
  const sep = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
  const grid = lines.map((l) => l.split(sep).map((c) => c.trim()));
  const head = grid[0];
  const num = (v: string) => Number(v.replace(/[^\d.\-]/g, ''));
  const body = grid.slice(1);
  const series = head.slice(1).map((name, k) => ({
    name: name || `Series ${k + 1}`,
    values: body.map((r) => (Number.isFinite(num(r[k + 1] ?? '')) ? num(r[k + 1] ?? '') : 0)),
  }));
  if (!series.length) return null;
  return { labels: body.map((r) => r[0] ?? ''), series };
}

export function ChartControls({ el, onChange }: { el: ChartElement; onChange: (el: DeckElement) => void }) {
  const set = (patch: Partial<ChartElement>) => onChange({ ...el, ...patch });
  const n = Math.max(el.labels.length, ...el.series.map((s) => s.values.length));
  const [paste, setPaste] = useState(false);
  const round = el.type === 'pie' || el.type === 'donut';
  const setValue = (k: number, i: number, raw: string) => {
    const v = Number(raw);
    set({
      series: el.series.map((s, j) => {
        if (j !== k) return s;
        const values = [...s.values];
        while (values.length < n) values.push(0);
        values[i] = Number.isFinite(v) ? v : 0;
        return { ...s, values };
      }),
    });
  };
  return (
    <div className="editbar-controls">
      <span className="seg-mini" role="group" aria-label="Chart type">
        {TYPES.map((t) => (
          <button key={t.id} type="button" className={cls(el.type === t.id && 'on')} onClick={() => set({ type: t.id })} title={t.label}>
            {t.icon} {t.label}
          </button>
        ))}
      </span>
      <Pop icon={<Database size={14} />} label="Data" title="Labels, series and values" className="chart-data-pop">
        {paste ? (
          <div className="chart-paste">
            <textarea
              autoFocus
              placeholder={'Paste cells from a spreadsheet:\nYear\tSales\tVisitors\n2024\t120\t900\n2025\t180\t1300'}
              onPaste={(e) => {
                const got = parseTable(e.clipboardData.getData('text'));
                if (got) {
                  e.preventDefault();
                  set(got);
                  setPaste(false);
                }
              }}
            />
            <button type="button" className="tool-btn" onClick={() => setPaste(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <>
            <div className="chart-grid" style={{ gridTemplateColumns: `minmax(90px, 1.2fr) repeat(${el.series.length}, minmax(70px, 1fr)) 24px` }}>
              <span className="chart-grid-h">Label</span>
              {el.series.map((s, k) => (
                <span key={k} className="chart-series-h">
                  <label className="swatch on" title="Series color">
                    <input
                      type="color"
                      value={s.color?.startsWith('#') ? s.color : '#f5c66b'}
                      onChange={(e) => set({ series: el.series.map((x, j) => (j === k ? { ...x, color: e.target.value } : x)) })}
                    />
                    <span style={{ background: seriesColor(s.color, k) }} />
                  </label>
                  <input
                    className="field"
                    value={s.name}
                    onChange={(e) => set({ series: el.series.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)) })}
                  />
                  {el.series.length > 1 && (
                    <button type="button" className="chart-x" onClick={() => set({ series: el.series.filter((_, j) => j !== k) })} aria-label={`Remove ${s.name}`}>
                      <X size={12} />
                    </button>
                  )}
                </span>
              ))}
              <span />
              {Array.from({ length: n }, (_, i) => (
                <div className="chart-grid-row" key={i} style={{ display: 'contents' }}>
                  <input
                    className="field"
                    value={el.labels[i] ?? ''}
                    onChange={(e) => {
                      const labels = [...el.labels];
                      while (labels.length < n) labels.push('');
                      labels[i] = e.target.value;
                      set({ labels });
                    }}
                  />
                  {el.series.map((s, k) => (
                    <input
                      key={k}
                      className="field num"
                      type="number"
                      value={s.values[i] ?? 0}
                      onChange={(e) => setValue(k, i, e.target.value)}
                    />
                  ))}
                  <button
                    type="button"
                    className="chart-x"
                    disabled={n < 2}
                    onClick={() =>
                      set({
                        labels: el.labels.filter((_, j) => j !== i),
                        series: el.series.map((s) => ({ ...s, values: s.values.filter((_, j) => j !== i) })),
                      })
                    }
                    aria-label="Remove row"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
            <div className="chart-data-acts">
              <button
                type="button"
                className="tool-btn"
                disabled={n >= 24}
                onClick={() => set({ labels: [...el.labels, `Item ${n + 1}`], series: el.series.map((s) => ({ ...s, values: [...s.values, 0] })) })}
              >
                <Plus size={13} /> Row
              </button>
              {!round && (
                <button
                  type="button"
                  className="tool-btn"
                  disabled={el.series.length >= 6}
                  onClick={() => set({ series: [...el.series, { name: `Series ${el.series.length + 1}`, values: Array(n).fill(0) }] })}
                >
                  <Plus size={13} /> Series
                </button>
              )}
              <button type="button" className="tool-btn" onClick={() => setPaste(true)}>
                <ClipboardPaste size={13} /> Paste from a spreadsheet
              </button>
            </div>
            {round && el.series.length > 1 && <p className="pop-note">Pie and donut charts show the first series.</p>}
          </>
        )}
      </Pop>
      <Pop icon={<Settings2 size={14} />} label="Options" title="Values, legend, grid, units, text size">
        <label className="pop-check">
          <input type="checkbox" checked={el.values !== false} onChange={(e) => set({ values: e.target.checked ? undefined : false })} />
          Show values
        </label>
        <label className="pop-check">
          <input type="checkbox" checked={el.legend ?? el.series.length > 1} onChange={(e) => set({ legend: e.target.checked })} />
          Legend
        </label>
        {!round && (
          <label className="pop-check">
            <input type="checkbox" checked={el.grid !== false} onChange={(e) => set({ grid: e.target.checked ? undefined : false })} />
            Grid lines
          </label>
        )}
        <div className="pop-row">
          <span>Before / after values</span>
          <input className="field unit" placeholder="$" value={el.prefix ?? ''} maxLength={6} onChange={(e) => set({ prefix: e.target.value || undefined })} />
          <input className="field unit" placeholder="%" value={el.suffix ?? ''} maxLength={6} onChange={(e) => set({ suffix: e.target.value || undefined })} />
        </div>
        <Range
          label="Text size"
          value={el.scale ?? 1}
          min={0.6}
          max={2}
          step={0.05}
          fmt={(v) => `${Math.round(v * 100)}%`}
          onChange={(v) => set({ scale: Math.abs(v - 1) < 0.01 ? undefined : v })}
        />
      </Pop>
    </div>
  );
}

// ---------- Video / embed ----------

export function EmbedControls({ el, onChange }: { el: EmbedElement; onChange: (el: DeckElement) => void }) {
  const set = (patch: Partial<EmbedElement>) => onChange({ ...el, ...patch });
  const info = embedInfo(el.url);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="editbar-controls">
      <span className="chip">
        <Video size={14} /> {info ? info.label : 'Video'}
      </span>
      <input
        className="field embed-url"
        placeholder="Paste a YouTube, Vimeo, Loom, Figma or video link"
        defaultValue={el.url}
        key={el.url}
        autoFocus={!el.url}
        onBlur={(e) => {
          const url = e.target.value.trim();
          if (url === el.url) return;
          if (url && !embedInfo(url)) return setError('That is not a web address');
          setError(null);
          set({ url });
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <button type="button" className="tool-btn" onClick={() => fileRef.current?.click()} disabled={busy} title="Upload a short MP4 / WebM clip (up to 18 MB)">
        {busy ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} {busy ? 'Uploading…' : 'Upload clip'}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="video/mp4,video/webm"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setBusy(true);
          setError(null);
          try {
            set({ url: await uploadVideo(f) });
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
      <label className="pop-check inline">
        <input type="checkbox" checked={!!el.autoplay} onChange={(e) => set({ autoplay: e.target.checked || undefined })} />
        Autoplay (muted)
      </label>
      <label className="pop-check inline">
        <input type="checkbox" checked={!!el.loop} onChange={(e) => set({ loop: e.target.checked || undefined })} />
        Loop
      </label>
      {error && <small className="editbar-error">{error}</small>}
      {info?.provider === 'web' && !error && <small className="crop-hint">Some sites refuse to show inside another page.</small>}
    </div>
  );
}
