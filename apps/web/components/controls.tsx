'use client';

import { useId, type CSSProperties, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { FONTS, FONT_GROUPS } from '@pm-deck/shared';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** On/off setting: the whole row is the switch. */
/** A stable id for a setting from its label ("Motion speed" → "motion-speed"): settings search and reveal find it. */
export function settingId(label: unknown): string | undefined {
  return typeof label === 'string' && label ? label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : undefined;
}

export function Switch({
  checked,
  onChange,
  label,
  hint,
  disabled,
  why,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
  /** Why it can't be changed right now (tooltip). */
  why?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={cx('switch-row', checked && 'on', disabled && 'is-fixed')}
      data-setting={settingId(label)}
      onClick={() => !disabled && onChange(!checked)}
      aria-disabled={disabled || undefined}
      title={disabled ? why ?? (checked ? 'At least one stays on' : undefined) : undefined}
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
      {locked ? (
        <span className="ccard-lock">Always on</span>
      ) : (
        <span className="ccard-switch" aria-hidden>
          <i />
        </span>
      )}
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
  setting,
}: {
  /** Id for settings search / reveal (default: from the label). */
  setting?: string;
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
    <div className="ui-slider" data-setting={setting ?? settingId(label)}>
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

/** Font picker over the font library (FONTS), grouped, each option drawn in its own font. '' = the first option. */
export function FontSelect({
  value,
  onChange,
  empty,
  extra = [],
  label = 'Font',
  className = 'field font-select',
}: {
  value: string | undefined;
  onChange: (font: string | undefined) => void;
  /** Label of the '' option (e.g. "Font: auto"). */
  empty: string;
  /** Options before the library, e.g. the deck's heading / text font. */
  extra?: { value: string; label: string; family?: string }[];
  label?: string;
  className?: string;
}) {
  return (
    <select
      className={className}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value || undefined)}
      aria-label={label}
      title={label}
    >
      <option value="">{empty}</option>
      {extra.map((o) => (
        <option key={o.value} value={o.value} style={o.family ? { fontFamily: o.family } : undefined}>
          {o.label}
        </option>
      ))}
      {FONT_GROUPS.map((g) => (
        <optgroup key={g} label={g}>
          {FONTS.filter((f) => f.group === g).map((f) => (
            <option key={f.id} value={f.id} style={{ fontFamily: f.family }}>
              {f.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
