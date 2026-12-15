'use client';

import { useId, type CSSProperties, type ReactNode } from 'react';
import { Check, RotateCcw } from 'lucide-react';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** On/off setting: the whole row is the switch. */
export function Switch({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={cx('switch-row', checked && 'on')}
      onClick={() => onChange(!checked)}
      disabled={disabled}
      title={disabled && checked ? 'At least one stays on' : undefined}
    >
      <span className="switch-text">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <span className="switch" aria-hidden>
        <i />
      </span>
    </button>
  );
}

/** A selectable card with a small picture and a check badge (one of several that can be on together). */
export function CheckCard({
  checked,
  onChange,
  title,
  desc,
  art,
  locked,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  title: string;
  desc?: string;
  art?: ReactNode;
  /** Always on, can't be switched off. */
  locked?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-disabled={locked || undefined}
      className={cx('ccard', checked && 'on', locked && 'locked')}
      onClick={() => !locked && onChange(!checked)}
      title={locked ? `${title} is always on` : undefined}
    >
      {art && <span className="ccard-art">{art}</span>}
      <span className="ccard-text">
        <b>{title}</b>
        {desc && <small>{desc}</small>}
      </span>
      <span className="ccard-badge" aria-hidden>
        <Check size={11} strokeWidth={3} />
      </span>
    </button>
  );
}

/**
 * Range slider: accent-filled track, a tick at the default value, an editable number and
 * a reset button. Double-click the track to reset.
 */
export function Slider({
  label,
  value,
  onChange,
  min = 0,
  max = 1,
  step = 0.05,
  def,
  unit = 'percent',
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Default value: drawn as a tick, and what reset goes back to. */
  def?: number;
  /** percent: 0–1 shown as 0–100%. times: shown as 1.0×. seconds: shown as 0.8 s. */
  unit?: 'percent' | 'times' | 'seconds';
}) {
  const id = useId();
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const frac = (v: number) => (v - min) / (max - min || 1);
  const shown = unit === 'percent' ? Math.round(value * 100) : Math.round(value * 10) / 10;
  const changed = def !== undefined && Math.abs(value - def) > 1e-6;
  return (
    <div className="ui-slider">
      <div className="ui-slider-head">
        <label htmlFor={id}>{label}</label>
        {changed && (
          <button
            type="button"
            className="ui-slider-reset"
            onClick={() => onChange(def)}
            title="Reset to default"
            aria-label={`Reset ${label}`}
          >
            <RotateCcw size={11} />
          </button>
        )}
        <span className="ui-slider-num">
          <input
            type="number"
            value={shown}
            min={unit === 'percent' ? min * 100 : min}
            max={unit === 'percent' ? max * 100 : max}
            step={unit === 'percent' ? 1 : 0.1}
            aria-label={`${label} value`}
            onChange={(e) => {
              if (e.target.value === '') return;
              const n = Number(e.target.value);
              if (Number.isFinite(n)) onChange(clamp(unit === 'percent' ? n / 100 : n));
            }}
          />
          <span>{unit === 'percent' ? '%' : unit === 'seconds' ? 's' : '×'}</span>
        </span>
      </div>
      <div
        className="ui-slider-track"
        style={{ '--f': frac(value), '--d': def === undefined ? -1 : frac(def) } as CSSProperties}
      >
        <input
          id={id}
          className="ui-range"
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          onDoubleClick={() => def !== undefined && onChange(def)}
        />
        {def !== undefined && <span className="ui-slider-tick" aria-hidden />}
      </div>
    </div>
  );
}
