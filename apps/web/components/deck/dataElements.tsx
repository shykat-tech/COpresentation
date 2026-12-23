'use client';

import { useRef, type CSSProperties, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Play } from 'lucide-react';
import { embedOf, isPageElement, type ChartElement, type EmbedElement, type TableElement, type TableRowLook } from '@pm-deck/shared';
import { apiBase } from '@/lib/apiBase';
import { PageEmbed } from './PageEmbed';
import { useSlide } from './context';
import { Selectable, cls, shapeColor } from './elements';

// ---------- Table ----------

/** Set while Tab moves to the next cell, so the old cell's blur doesn't end typing. */
let movingCell = false;

export function Table({ p, className }: { p: string; className?: string }) {
  const ctx = useSlide();
  const el = ctx.get<TableElement>(p);
  if (!el || el.kind !== 'table') return null;
  const prefix = `${p}.rows.`;
  const editing = ctx.editingPath?.startsWith(prefix) ? ctx.editingPath.slice(prefix.length) : null;
  const header = el.header !== false;
  const cols = Math.max(1, ...el.rows.map((r) => r.length));
  const style: Record<string, string | number> = {};
  if (el.scale && el.scale !== 1) style['--tb-s'] = el.scale;
  if (el.headFill !== undefined) style['--tb-head'] = el.headFill === '' ? 'transparent' : shapeColor(el.headFill);
  if (el.align) style['--tb-align'] = el.align;
  const d = el.design;
  if (d) {
    style['--fs'] = `${d.size}cqw`;
    style['--tb-pad'] = d.pad ? `${d.pad[0]}cqw ${d.pad[1]}cqw` : '0.8cqw';
    style['--tb-va'] = d.top ? 'top' : 'middle';
    if (d.leading) style['--tb-lh'] = d.leading;
    if (d.border) style['--tb-border'] = d.border;
    if (d.line) style['--tb-line'] = d.line;
  }
  /** A designed table's row: the header, the closing rows (counted from the end), or the body rows in turn. */
  const rowLook = (r: number): TableRowLook | undefined => {
    if (!d) return undefined;
    if (header && r === 0) return d.head;
    const foot = d.foot ?? [];
    const f = r - (el.rows.length - foot.length);
    if (f >= 0 && r > 0) return foot[f];
    const body = d.rows ?? [];
    return body.length ? body[(r - (header ? 1 : 0)) % body.length] : undefined;
  };
  const rowStyle = (r: number): CSSProperties | undefined => {
    const k = rowLook(r);
    if (!k) return undefined;
    return { background: k.fill, color: k.color, fontWeight: k.weight, height: k.h ? `${k.h}cqw` : undefined };
  };

  const commit = (node: HTMLElement, r: number, c: number) => {
    const now = ctx.get<TableElement>(p);
    if (!now || now.kind !== 'table') return now;
    const text = node.innerText.replace(/\n$/, '');
    if ((now.rows[r]?.[c] ?? '') === text) return now;
    const rows = now.rows.map((row) => [...row]);
    while (rows[r].length < cols) rows[r].push('');
    rows[r][c] = text;
    const next = { ...now, rows };
    ctx.update(p, next);
    return next;
  };

  return (
    <Selectable p={p} el={el} className={cls('el-table', d ? 'tb-designed' : `tb-${el.look ?? 'lines'}`, className)} style={style as CSSProperties}>
      <table data-table={p}>
        {d?.cols && (
          <colgroup>
            {Array.from({ length: cols }, (_, c) => (
              <col key={c} style={{ width: d.cols![c] ? `${d.cols![c]}%` : undefined }} />
            ))}
          </colgroup>
        )}
        <tbody>
          {el.rows.map((row, r) => (
            <tr key={r} style={rowStyle(r)}>
              {Array.from({ length: cols }, (_, c) => {
                const head = (header && r === 0) || (!!el.headCol && c === 0);
                const Tag = head ? 'th' : 'td';
                const on = editing === `${r}.${c}`;
                return (
                  <Tag
                    key={c}
                    data-cell={`${r}.${c}`}
                    className={cls(on && 'is-typing')}
                    style={d?.aligns?.[c] ? { textAlign: d.aligns[c] } : undefined}
                    contentEditable={on}
                    suppressContentEditableWarning
                    spellCheck={on}
                    onPointerDown={on ? (e) => e.stopPropagation() : undefined}
                    onBlur={
                      on
                        ? (e: FocusEvent<HTMLElement>) => {
                            commit(e.currentTarget, r, c);
                            if (movingCell) movingCell = false;
                            else ctx.setEditing(null);
                          }
                        : undefined
                    }
                    onKeyDown={
                      on
                        ? (e: KeyboardEvent<HTMLElement>) => {
                            e.stopPropagation();
                            if (e.key === 'Escape') {
                              e.currentTarget.innerText = row[c] ?? '';
                              e.currentTarget.blur();
                            } else if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              e.currentTarget.blur();
                            } else if (e.key === 'Tab') {
                              e.preventDefault();
                              const now = commit(e.currentTarget, r, c) ?? el;
                              const back = e.shiftKey;
                              let nr = r;
                              let nc = c + (back ? -1 : 1);
                              if (nc >= cols) (nc = 0), nr++;
                              if (nc < 0) (nc = cols - 1), nr--;
                              if (nr < 0) return;
                              // Tab in the last cell adds a row.
                              if (nr >= now.rows.length) ctx.update(p, { ...now, rows: [...now.rows, Array(cols).fill('')] });
                              movingCell = true;
                              ctx.setEditing(`${prefix}${nr}.${nc}`);
                            }
                          }
                        : undefined
                    }
                  >
                    {row[c] ?? ''}
                  </Tag>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </Selectable>
  );
}

// ---------- Chart ----------

/** Series colors from the slide's accent when the PM hasn't picked one. */
const PALETTE = [
  'var(--accent)',
  'color-mix(in srgb, var(--accent) 55%, var(--fg))',
  'color-mix(in srgb, var(--accent) 45%, var(--bg))',
  'color-mix(in srgb, var(--fg) 70%, var(--bg))',
  'color-mix(in srgb, var(--accent) 30%, var(--fg))',
  'color-mix(in srgb, var(--fg) 40%, var(--bg))',
];
export const seriesColor = (c: string | undefined, i: number) => (c ? shapeColor(c) : PALETTE[i % PALETTE.length]);

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const mag = 10 ** Math.floor(Math.log10(v));
  const n = v / mag;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * mag;
}

function fmtNum(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return `${+(v / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${+(v / 1e6).toFixed(1)}M`;
  if (a >= 1e4) return `${+(v / 1e3).toFixed(1)}k`;
  return `${+v.toFixed(2)}`;
}

export function Chart({ p, className }: { p: string; className?: string }) {
  const ctx = useSlide();
  const el = ctx.get<ChartElement>(p);
  if (!el || el.kind !== 'chart') return null;
  // Drawn in a viewBox with the element's own proportions, so text never stretches.
  const bw = el.box?.w ?? 40;
  const bh = el.box?.h ?? 40;
  const W = 1000;
  const H = Math.round(W / Math.max(0.2, (bw * 12.8) / (bh * 7.2)));
  // 17px at a 1280-wide slide.
  const fs = (17 / ((bw * 12.8) / 1000)) * (el.scale ?? 1);
  return (
    <Selectable p={p} el={el} className={cls('el-chart', className)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label={`${el.type} chart`}>
        <ChartBody el={el} W={W} H={H} fs={fs} />
      </svg>
    </Selectable>
  );
}

function ChartBody({ el, W, H, fs }: { el: ChartElement; W: number; H: number; fs: number }): ReactNode {
  const fmt = (v: number) => `${el.prefix ?? ''}${fmtNum(v)}${el.suffix ?? ''}`;
  const showValues = el.values !== false;
  const legend = el.legend ?? el.series.length > 1;
  const series = el.series.length ? el.series : [{ name: 'Series', values: [] }];
  const n = Math.max(el.labels.length, ...series.map((s) => s.values.length), 1);
  const textFill = { fill: 'var(--fg)' };
  const muted = { fill: 'var(--fg)', opacity: 0.6 };
  const legendH = legend ? fs * 2.2 : 0;

  const legendNode = legend && (
    <g transform={`translate(0 ${H - fs * 0.6})`}>
      {series.map((s, i) => {
        const x = (i * W) / Math.max(series.length, 3);
        return (
          <g key={i} transform={`translate(${x} 0)`}>
            <rect y={-fs * 0.85} width={fs * 0.9} height={fs * 0.9} rx={fs * 0.2} style={{ fill: seriesColor(s.color, i) }} />
            <text x={fs * 1.4} fontSize={fs} style={muted}>
              {s.name}
            </text>
          </g>
        );
      })}
    </g>
  );

  // Pie / donut: the first series, one slice per label.
  if (el.type === 'pie' || el.type === 'donut') {
    const s = series[0];
    const vals = Array.from({ length: n }, (_, i) => Math.max(0, s.values[i] ?? 0));
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    const listW = W * 0.42;
    const r = Math.min((W - listW) / 2, H / 2) * 0.92;
    const cx = (W - listW) / 2;
    const cy = H / 2;
    const inner = el.type === 'donut' ? r * 0.6 : 0;
    let a0 = -Math.PI / 2;
    const arcs = vals.map((v, i) => {
      const a1 = a0 + (v / total) * Math.PI * 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const pt = (rad: number, a: number) => `${cx + rad * Math.cos(a)} ${cy + rad * Math.sin(a)}`;
      const d =
        v >= total
          ? `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0` +
            (inner ? `M${cx - inner} ${cy}a${inner} ${inner} 0 1 1 ${2 * inner} 0a${inner} ${inner} 0 1 1 ${-2 * inner} 0` : '')
          : inner
            ? `M${pt(r, a0)}A${r} ${r} 0 ${large} 1 ${pt(r, a1)}L${pt(inner, a1)}A${inner} ${inner} 0 ${large} 0 ${pt(inner, a0)}Z`
            : `M${cx} ${cy}L${pt(r, a0)}A${r} ${r} 0 ${large} 1 ${pt(r, a1)}Z`;
      const mid = (a0 + a1) / 2;
      a0 = a1;
      return { d, i, v, mid };
    });
    return (
      <>
        {arcs.map((a) => (
          <path key={a.i} d={a.d} fillRule="evenodd" style={{ fill: seriesColor(undefined, a.i), stroke: 'var(--bg)', strokeWidth: fs * 0.15 }} />
        ))}
        {el.type === 'donut' && showValues && (
          <text x={cx} y={cy + fs * 0.7} textAnchor="middle" fontSize={fs * 2} fontWeight={600} style={textFill}>
            {fmt(vals.reduce((a, b) => a + b, 0))}
          </text>
        )}
        {vals.map((v, i) => (
          <g key={i} transform={`translate(${W - listW + fs} ${cy - (n * fs * 1.9) / 2 + i * fs * 1.9 + fs})`}>
            <rect y={-fs * 0.85} width={fs * 0.9} height={fs * 0.9} rx={fs * 0.2} style={{ fill: seriesColor(undefined, i) }} />
            <text x={fs * 1.5} fontSize={fs} style={textFill}>
              {el.labels[i] ?? `Item ${i + 1}`}
              {showValues && (
                <tspan style={{ opacity: 0.6 }} dx={fs * 0.6}>
                  {fmt(v)} · {Math.round((v / total) * 100)}%
                </tspan>
              )}
            </text>
          </g>
        ))}
      </>
    );
  }

  const all = series.flatMap((s) => s.values.slice(0, n));
  const max = niceMax(Math.max(0, ...all));
  const min = Math.min(0, ...all) < 0 ? -niceMax(-Math.min(...all)) : 0;
  const span = max - min || 1;
  const ticks = 4;

  // Horizontal bars.
  if (el.type === 'bar') {
    const left = Math.min(W * 0.3, fs * 0.6 * Math.max(4, ...el.labels.map((l) => l.length)) + fs);
    const top = fs * 0.5;
    const plotW = W - left - fs * 4;
    const plotH = H - top - legendH - fs * 1.8;
    const band = plotH / n;
    const bar = (band * 0.72) / series.length;
    const x = (v: number) => left + ((v - min) / span) * plotW;
    return (
      <>
        {el.grid !== false &&
          Array.from({ length: ticks + 1 }, (_, t) => {
            const v = min + (span * t) / ticks;
            return (
              <g key={t}>
                <line x1={x(v)} x2={x(v)} y1={top} y2={top + plotH} style={{ stroke: 'var(--fg)', opacity: 0.12 }} />
                <text x={x(v)} y={top + plotH + fs * 1.4} fontSize={fs * 0.85} textAnchor="middle" style={muted}>
                  {fmt(v)}
                </text>
              </g>
            );
          })}
        {Array.from({ length: n }, (_, i) => (
          <g key={i}>
            <text x={left - fs * 0.6} y={top + band * i + band / 2 + fs * 0.35} fontSize={fs} textAnchor="end" style={textFill}>
              {el.labels[i] ?? ''}
            </text>
            {series.map((s, k) => {
              const v = s.values[i] ?? 0;
              const y = top + band * i + band * 0.14 + bar * k;
              const x0 = x(Math.min(0, v));
              const x1 = x(Math.max(0, v));
              return (
                <g key={k}>
                  <rect x={x0} y={y} width={Math.max(0, x1 - x0)} height={bar * 0.9} rx={Math.min(bar * 0.2, fs * 0.4)} style={{ fill: seriesColor(s.color, k) }} />
                  {showValues && (
                    <text x={x1 + fs * 0.4} y={y + bar * 0.45 + fs * 0.35} fontSize={fs * 0.9} style={muted}>
                      {fmt(v)}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        ))}
        {legendNode}
      </>
    );
  }

  // Columns, lines, areas.
  const left = fs * 4;
  const top = fs * 1.4;
  const plotW = W - left - fs;
  const plotH = H - top - legendH - fs * 2.2;
  const band = plotW / n;
  const y = (v: number) => top + plotH - ((v - min) / span) * plotH;
  const cxAt = (i: number) => left + band * i + band / 2;
  return (
    <>
      {Array.from({ length: ticks + 1 }, (_, t) => {
        const v = min + (span * t) / ticks;
        return (
          <g key={t}>
            {el.grid !== false && (
              <line x1={left} x2={left + plotW} y1={y(v)} y2={y(v)} style={{ stroke: 'var(--fg)', opacity: v === 0 ? 0.3 : 0.12 }} />
            )}
            <text x={left - fs * 0.5} y={y(v) + fs * 0.35} fontSize={fs * 0.85} textAnchor="end" style={muted}>
              {fmt(v)}
            </text>
          </g>
        );
      })}
      {Array.from({ length: n }, (_, i) => (
        <text key={i} x={cxAt(i)} y={top + plotH + fs * 1.5} fontSize={fs} textAnchor="middle" style={textFill}>
          {el.labels[i] ?? ''}
        </text>
      ))}
      {el.type === 'column'
        ? series.map((s, k) => {
            const w = (band * 0.7) / series.length;
            return Array.from({ length: n }, (_, i) => {
              const v = s.values[i] ?? 0;
              const x = left + band * i + band * 0.15 + w * k;
              const y0 = y(Math.max(0, v));
              const y1 = y(Math.min(0, v));
              return (
                <g key={`${k}-${i}`}>
                  <rect x={x} y={y0} width={w * 0.9} height={Math.max(0, y1 - y0)} rx={Math.min(w * 0.18, fs * 0.5)} style={{ fill: seriesColor(s.color, k) }} />
                  {showValues && (
                    <text x={x + w * 0.45} y={y0 - fs * 0.45} fontSize={fs * 0.9} textAnchor="middle" style={muted}>
                      {fmt(v)}
                    </text>
                  )}
                </g>
              );
            });
          })
        : series.map((s, k) => {
            const pts = Array.from({ length: n }, (_, i) => [cxAt(i), y(s.values[i] ?? 0)] as const);
            const line = pts.map(([x, yy], i) => `${i ? 'L' : 'M'}${x} ${yy}`).join('');
            const color = seriesColor(s.color, k);
            return (
              <g key={k}>
                {el.type === 'area' && (
                  <path d={`${line}L${pts[n - 1][0]} ${y(0)}L${pts[0][0]} ${y(0)}Z`} style={{ fill: color, opacity: 0.22 }} />
                )}
                <path d={line} style={{ fill: 'none', stroke: color, strokeWidth: fs * 0.28, strokeLinejoin: 'round', strokeLinecap: 'round' }} />
                {pts.map(([x, yy], i) => (
                  <g key={i}>
                    <circle cx={x} cy={yy} r={fs * 0.38} style={{ fill: 'var(--bg)', stroke: color, strokeWidth: fs * 0.2 }} />
                    {showValues && (
                      <text x={x} y={yy - fs * 0.8} fontSize={fs * 0.85} textAnchor="middle" style={muted}>
                        {fmt(s.values[i] ?? 0)}
                      </text>
                    )}
                  </g>
                ))}
              </g>
            );
          })}
      {legendNode}
    </>
  );
}

// ---------- Video / embed ----------

export function Embed({ p, className }: { p: string; className?: string }) {
  const ctx = useSlide();
  const el = ctx.get<EmbedElement>(p);
  const videoRef = useRef<HTMLVideoElement>(null);
  if (!el || el.kind !== 'embed') return null;
  const info = embedOf(el, apiBase());
  const style: Record<string, string> = {};
  if (el.radius !== undefined) style['--em-r'] = `${el.radius}cqw`;
  // Pages, Figma prototypes and uploaded designs: in a device, a picture until the audience tries them.
  if (isPageElement(el)) {
    const page = info ?? { provider: 'web' as const, src: '', label: 'Add a page or prototype' };
    return <PageEmbed p={p} el={el} info={page} className={className} style={style as CSSProperties} />;
  }
  // The editor and thumbnails show a still (a live player would catch the clicks); presenting plays it.
  const live = !ctx.editable && !ctx.still && !!info;
  const poster = el.poster || info?.thumb;
  return (
    <Selectable p={p} el={el} className={cls('el-embed', live && 'is-live', className)} style={style as CSSProperties}>
      {live && info.provider === 'video' ? (
        <video
          ref={videoRef}
          src={info.src}
          poster={poster}
          controls
          playsInline
          autoPlay={el.autoplay}
          muted={el.autoplay}
          loop={el.loop}
          className="embed-frame"
        />
      ) : live ? (
        <iframe
          src={info.src}
          title={info.label}
          className="embed-frame"
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
          allowFullScreen
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-forms"
        />
      ) : (
        <span className="embed-still" style={poster ? { backgroundImage: `url("${poster.replace(/"/g, '%22')}")` } : undefined}>
          <span className="embed-play">
            <Play size={18} />
          </span>
          <span className="embed-tag">
            {info ? info.label : 'Paste a link'}
            {ctx.editable && info && <em> · plays when presenting</em>}
          </span>
        </span>
      )}
    </Selectable>
  );
}
