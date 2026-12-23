'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { RefreshCw, X } from 'lucide-react';
import {
  GENERATED_SLIDE_IDS,
  REGEN_TONES,
  applyRegenLook,
  fontFamily,
  hasPrices,
  hasRegenLook,
  normalizeDeck,
  type Deck,
  type RegeneratePrefs,
} from '@pm-deck/shared';
import { api } from '@/lib/api';
import { notify } from '@/lib/dialog';
import { Switch } from '@/components/controls';
import { JobSteps } from '@/components/builder/parts';
import { useJob } from '@/components/builder/useJob';
import { FONT_PAIRS } from '../ControlPanel';
import { SCENES, stillBackground } from '../scenes';
import { cls } from '../elements';

/**
 * Top bar → Regenerate: generate the deck again with the PM's preferences. Text (tone, instructions) is rewritten by
 * the builder's `regenerate` job; the look (colors, pages, style, background, highlights, fonts) is applied with it,
 * or straight away when only the look changes. The deck as it was is kept as a version either way.
 */
export function RegenerateDialog({
  deck,
  beforeChange,
  onLook,
  onDone,
  onClose,
}: {
  deck: Deck;
  /** Save pending edits first. */
  beforeChange: () => Promise<void>;
  /** Look-only change: applied to the open deck (autosaved). */
  onLook: (deck: Deck) => void;
  /** The job saved the deck on the server: take it. */
  onDone: (deck: Deck) => void;
  onClose: () => void;
}) {
  const writable = deck.slides.filter(
    (s) =>
      !s.hidden &&
      (s.fixed ? (s.fill?.mode ?? 'write') === 'write' && !hasPrices(s) : (GENERATED_SLIDE_IDS as readonly string[]).includes(s.id)),
  );
  const pages = writable.some((s) => s.fixed);
  const [prefs, setPrefs] = useState<RegeneratePrefs>({ rewrite: writable.length > 0 });
  const [jobId, setJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { job, error: pollError } = useJob(jobId);
  const running = busy || job?.status === 'running' || (jobId !== null && !job && !pollError);

  const set = (p: Partial<RegeneratePrefs>) => setPrefs((cur) => ({ ...cur, ...p }));
  const changes = prefs.rewrite || hasRegenLook(prefs);

  // The parent's callbacks change every render: the effect below must not restart with them.
  const cb = useRef({ onDone, onClose });
  cb.current = { onDone, onClose };

  // The job finished: load what it saved.
  useEffect(() => {
    if (job?.status !== 'done') return;
    let gone = false;
    api
      .getDeck(deck.id)
      .then((d) => {
        if (gone) return;
        cb.current.onDone(normalizeDeck(d));
        const failed = job.steps.filter((s) => s.status === 'failed').length;
        if (failed) {
          notify({
            tone: 'info',
            title: 'Generated again, with gaps',
            message: `${failed} slide${failed > 1 ? 's' : ''} could not be rewritten and kept their text. The deck as it was is in Version history.`,
          });
        }
        cb.current.onClose();
      })
      .catch((err: Error) => !gone && setError(err.message));
    return () => {
      gone = true;
    };
  }, [job, deck.id]);

  const go = async () => {
    setError(null);
    setBusy(true);
    try {
      await beforeChange();
      if (!prefs.rewrite) {
        await api.saveVersion(deck.id, 'Before restyling');
        onLook(applyRegenLook(deck, prefs));
        onClose();
        return;
      }
      const j = await api.regenerate(deck.id, prefs);
      setJobId(j.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const brand = prefs.brandColor ?? deck.theme.brand.primary;
  const pageBg = (prefs.base ?? deck.theme.base) === 'light' ? '#f3f3f5' : '#0c0c11';
  const failedMsg = error ?? pollError ?? (job?.status === 'failed' ? job.error : null);

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && !running && onClose()}>
      <div className="modal regen" role="dialog" aria-modal="true" aria-labelledby="regen-title">
        <header className="modal-head">
          <div>
            <h2 id="regen-title">Generate again</h2>
            <p>Not happy with this draft? Say what to change. The deck as it is now is kept in Version history.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={running} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="modal-body regen-body">
          {job ? (
            <JobSteps job={job} />
          ) : (
            <>
              <section className="regen-sec">
                <h3>Text</h3>
                <Switch
                  label="Rewrite the text with AI"
                  hint={
                    pages
                      ? `${writable.length} pages written for this client, in the same design. COdesign’s own pages and pages with your prices are kept.`
                      : writable.length
                      ? `${writable.length} client slides: cover, brief, tone, recommendation, sitemap, tech stack, timeline. A timeline with your prices is kept.`
                      : 'This deck has none of the generated slides left.'
                  }
                  checked={prefs.rewrite}
                  disabled={!writable.length}
                  onChange={(rewrite) => set({ rewrite })}
                />
                {prefs.rewrite && (
                  <>
                    <Chips label="Tone">
                      <Chip on={!prefs.tone} onClick={() => set({ tone: undefined })}>
                        As now
                      </Chip>
                      {REGEN_TONES.map((t) => (
                        <Chip key={t.id} on={prefs.tone === t.id} title={t.desc} onClick={() => set({ tone: t.id })}>
                          {t.name}
                        </Chip>
                      ))}
                    </Chips>
                    <label className="regen-row">
                      <span className="field-label">What to change</span>
                      <textarea
                        className="field"
                        rows={3}
                        maxLength={2000}
                        value={prefs.instructions ?? ''}
                        onChange={(e) => set({ instructions: e.target.value })}
                        placeholder="e.g. Shorter headlines. Focus on the mobile app, not the website. Recommend e-commerce."
                      />
                    </label>
                  </>
                )}
              </section>

              <section className="regen-sec">
                <h3>Look</h3>
                <div className="regen-row">
                  <span className="field-label">Brand color</span>
                  <div className="color-pick">
                    <input
                      type="color"
                      value={brand}
                      onChange={(e) => set({ brandColor: e.target.value })}
                      aria-label="Brand color"
                    />
                    <code>{brand}</code>
                    {prefs.brandColor && (
                      <button type="button" className="link-btn" onClick={() => set({ brandColor: undefined })}>
                        Keep current
                      </button>
                    )}
                  </div>
                </div>
                <Chips label="Pages">
                  <Chip on={!prefs.base} onClick={() => set({ base: undefined })}>
                    Keep
                  </Chip>
                  <Chip on={prefs.base === 'dark'} onClick={() => set({ base: 'dark' })}>
                    Dark
                  </Chip>
                  <Chip on={prefs.base === 'light'} onClick={() => set({ base: 'light' })}>
                    Light
                  </Chip>
                </Chips>
                <Chips label="Style">
                  <Chip on={!prefs.layer} onClick={() => set({ layer: undefined })}>
                    Keep
                  </Chip>
                  <Chip on={prefs.layer === 'regular'} title="Clean and simple" onClick={() => set({ layer: 'regular' })}>
                    Regular
                  </Chip>
                  <Chip on={prefs.layer === 'premium'} title="Glass, glow, line art" onClick={() => set({ layer: 'premium' })}>
                    Premium
                  </Chip>
                  <Chip
                    on={prefs.layer === 'immersive'}
                    title="Full-screen moving scenes"
                    onClick={() => set({ layer: 'immersive' })}
                  >
                    Immersive
                  </Chip>
                </Chips>
                <Chips label="Background">
                  <Chip on={!prefs.scene} onClick={() => set({ scene: undefined })}>
                    Keep
                  </Chip>
                  {SCENES.map((s) => (
                    <Chip key={s.value} on={prefs.scene === s.value} title={s.desc} onClick={() => set({ scene: s.value })}>
                      <span
                        className="regen-swatch"
                        style={{ background: stillBackground(s.value, { colorA: brand, colorB: brand, background: pageBg }) }}
                      />
                      {s.label}
                    </Chip>
                  ))}
                </Chips>
                <Chips label="Highlights">
                  <Chip on={!prefs.accent} onClick={() => set({ accent: undefined })}>
                    Keep
                  </Chip>
                  <Chip on={prefs.accent === 'neutral'} onClick={() => set({ accent: 'neutral' })}>
                    Neutral
                  </Chip>
                  <Chip on={prefs.accent === 'brand'} onClick={() => set({ accent: 'brand' })}>
                    Brand color
                  </Chip>
                </Chips>
                <Chips label="Fonts">
                  <Chip on={!prefs.fonts} onClick={() => set({ fonts: undefined })}>
                    Keep
                  </Chip>
                  {FONT_PAIRS.map((p) => (
                    <Chip
                      key={p.name}
                      on={!!prefs.fonts && prefs.fonts.display === p.display && prefs.fonts.body === p.body}
                      style={{ fontFamily: fontFamily(p.display) ?? "'Poppins', sans-serif" }}
                      onClick={() => set({ fonts: { display: p.display, body: p.body } })}
                    >
                      {p.name}
                    </Chip>
                  ))}
                </Chips>
              </section>
            </>
          )}
          {failedMsg && (
            <p className="form-error" role="alert">
              {failedMsg}
            </p>
          )}
        </div>

        <footer className="scene-code-foot">
          <button type="button" className="tool-btn" onClick={onClose} disabled={running}>
            {job?.status === 'failed' ? 'Close' : 'Cancel'}
          </button>
          {!job && (
            <button type="button" className="primary-btn" onClick={go} disabled={!changes || running}>
              <RefreshCw size={14} className={cls(running && 'spin')} />{' '}
              {prefs.rewrite ? 'Generate again' : 'Apply look'}
            </button>
          )}
          {job?.status === 'failed' && (
            <button type="button" className="primary-btn" onClick={() => setJobId(null)}>
              Back to preferences
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

function Chips({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="regen-row">
      <span className="field-label">{label}</span>
      <div className="regen-chips" role="radiogroup" aria-label={label}>
        {children}
      </div>
    </div>
  );
}

function Chip({
  on,
  onClick,
  title,
  style,
  children,
}: {
  on: boolean;
  onClick: () => void;
  title?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <button type="button" role="radio" aria-checked={on} className={cls('regen-chip', on && 'on')} title={title} style={style} onClick={onClick}>
      {children}
    </button>
  );
}
