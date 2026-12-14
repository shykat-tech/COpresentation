'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Copy, ImageUp, Loader2, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import {
  DEFAULT_SCENE,
  RELATIONSHIP_PRESETS,
  resolveLayer,
  type AccentMode,
  type AwardsMode,
  type ClienteleMode,
  type Deck,
  type IntroMode,
  type Relationship,
  type ScenePreset,
  type SceneSettings,
  type ServiceLine,
  type Slide,
  type SlideStyle,
  type StyleLayer,
  type SurfaceMode,
} from '@pm-deck/shared';
import { cls } from './elements';
import { LAYOUTS, layoutOf } from './layouts';
import { WorksPicker } from './WorksPicker';

function Seg<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="seg" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={cls(value === o.value && 'on')}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="prow">
      <div className="prow-label">
        {label}
        {hint && <small>{hint}</small>}
      </div>
      {children}
    </div>
  );
}

const LAYER_LABEL: Record<StyleLayer, string> = { regular: 'Regular', premium: 'Premium', immersive: 'Immersive' };

export function ControlPanel({
  deck,
  slide,
  tab,
  onTab,
  onDeck,
  onSlide,
  onAllSlides,
  onDuplicate,
  onDelete,
  onGoTo,
}: {
  deck: Deck;
  slide: Slide | undefined;
  tab: 'deck' | 'slide';
  onTab: (t: 'deck' | 'slide') => void;
  onDeck: (next: Deck) => void;
  onSlide: (patch: Partial<Slide>) => void;
  onAllSlides: (patch: Partial<Slide>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onGoTo?: (slideId: string) => void;
}) {
  const setTheme = (patch: Partial<Deck['theme']>) => onDeck({ ...deck, theme: { ...deck.theme, ...patch } });
  const setSettings = (patch: Partial<Deck['settings']>) =>
    onDeck({ ...deck, settings: { ...deck.settings, ...patch } });

  const toggleLayer = (layer: StyleLayer, on: boolean) => {
    const layers = on
      ? Array.from(new Set([...deck.theme.layers, layer]))
      : deck.theme.layers.filter((l) => l !== layer);
    const all: StyleLayer[] = ['regular', ...layers.filter((l) => l !== 'regular')];
    setTheme({
      layers: all,
      defaultLayer: all.includes(deck.theme.defaultLayer) ? deck.theme.defaultLayer : 'regular',
    });
  };

  const toggleService = (s: ServiceLine, on: boolean) => {
    const services = on ? Array.from(new Set([...deck.settings.services, s])) : deck.settings.services.filter((x) => x !== s);
    if (services.length) setSettings({ services });
  };

  return (
    <aside className="panel">
      <div className="panel-tabs">
        <button type="button" className={cls(tab === 'deck' && 'on')} onClick={() => onTab('deck')}>
          Deck
        </button>
        <button type="button" className={cls(tab === 'slide' && 'on')} onClick={() => onTab('slide')}>
          This slide
        </button>
      </div>

      {tab === 'deck' && (
        <div className="panel-body">
          <h4>Client</h4>
          <Row label="Client logo" hint="Shown on the cover, the contact slide and the dashboard.">
            <ClientLogo deck={deck} onDeck={onDeck} />
          </Row>
          <h4>Look</h4>
          <Row label="Default page theme" hint="Slides set to “Deck” follow this. Change any slide in This slide.">
            <Seg
              value={deck.theme.base}
              options={[
                { value: 'dark', label: 'Dark' },
                { value: 'light', label: 'Light' },
              ]}
              onChange={(base) => setTheme({ base })}
            />
          </Row>
          <Row label="Style" hint="Combine layers. Regular is always on.">
            <div className="checks">
              {(['regular', 'premium', 'immersive'] as StyleLayer[]).map((l) => (
                <label key={l} className={cls('check', l === 'regular' && 'locked')}>
                  <input
                    type="checkbox"
                    checked={l === 'regular' || deck.theme.layers.includes(l)}
                    disabled={l === 'regular'}
                    onChange={(e) => toggleLayer(l, e.target.checked)}
                  />
                  {LAYER_LABEL[l]}
                </label>
              ))}
            </div>
          </Row>
          <Row label="Content slides use" hint="Covers and dividers get the strongest layer; budget and terms stay calm.">
            <Seg
              value={deck.theme.defaultLayer}
              options={deck.theme.layers.map((l) => ({ value: l, label: LAYER_LABEL[l] }))}
              onChange={(defaultLayer) => setTheme({ defaultLayer })}
            />
          </Row>
          <Row label="Client brand color" hint="Used by slides with a Brand page theme or Client brand accent.">
            <div className="color-row">
              <input
                type="color"
                value={deck.theme.brand.primary}
                onChange={(e) => setTheme({ brand: { ...deck.theme.brand, primary: e.target.value } })}
                aria-label="Brand color"
              />
              <input
                className="field"
                value={deck.theme.brand.primary}
                onChange={(e) =>
                  /^#[0-9a-f]{6}$/i.test(e.target.value) &&
                  setTheme({ brand: { ...deck.theme.brand, primary: e.target.value } })
                }
              />
            </div>
          </Row>

          <h4>Audience</h4>
          <Row label="Client relationship" hint="Sets intro, clientele and awards for you.">
            <Seg<Relationship>
              value={deck.settings.relationship}
              options={[
                { value: 'new', label: 'New' },
                { value: 'existing', label: 'Existing' },
                { value: 'retainer', label: 'Retainer' },
              ]}
              onChange={(relationship) => setSettings({ relationship, ...RELATIONSHIP_PRESETS[relationship] })}
            />
          </Row>
          <Row label="Intro" hint="Long: brand hero + about. Short: brand hero only. Custom: brand hero + your own about.">
            <Seg<IntroMode>
              value={deck.settings.intro}
              options={[
                { value: 'long', label: 'Long' },
                { value: 'short', label: 'Short' },
                { value: 'custom', label: 'Custom' },
                { value: 'off', label: 'Off' },
              ]}
              onChange={(intro) => setSettings({ intro })}
            />
          </Row>
          <Row label="Clientele">
            <Seg<ClienteleMode>
              value={deck.settings.clientele}
              options={[
                { value: 'both', label: 'Both' },
                { value: 'local', label: 'Local' },
                { value: 'international', label: 'Intl' },
                { value: 'off', label: 'Off' },
              ]}
              onChange={(clientele) => setSettings({ clientele })}
            />
          </Row>
          <Row label="Awards">
            <Seg<AwardsMode>
              value={deck.settings.awards}
              options={[
                { value: 'full', label: 'Full' },
                { value: 'minimal', label: 'Minimal' },
                { value: 'off', label: 'Off' },
              ]}
              onChange={(awards) => setSettings({ awards })}
            />
          </Row>

          <h4>Case studies</h4>
          <Row label="Our works" hint="Switch a project on to add its cover and gallery slides. Change each slide’s template in This slide.">
            <WorksPicker deck={deck} onDeck={onDeck} onGoTo={onGoTo} />
          </Row>

          <h4>Services pitched</h4>
          <div className="checks">
            {(['tech', 'design'] as ServiceLine[]).map((s) => (
              <label key={s} className="check">
                <input
                  type="checkbox"
                  checked={deck.settings.services.includes(s)}
                  onChange={(e) => toggleService(s, e.target.checked)}
                />
                {s === 'tech' ? 'Tech' : 'Design'}
              </label>
            ))}
          </div>
        </div>
      )}

      {tab === 'slide' && slide && (
        <SlideTab deck={deck} slide={{ ...slide, scene: { ...DEFAULT_SCENE, ...(typeof slide.scene === 'object' ? slide.scene : {}) } }} onSlide={onSlide} onAllSlides={onAllSlides} onDuplicate={onDuplicate} onDelete={onDelete} />
      )}
    </aside>
  );
}

function SlideTab({
  deck,
  slide,
  onSlide,
  onAllSlides,
  onDuplicate,
  onDelete,
}: {
  deck: Deck;
  slide: Slide;
  onSlide: (patch: Partial<Slide>) => void;
  onAllSlides: (patch: Partial<Slide>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      {(
        <div className="panel-body">
          <h4>{slide.label}</h4>
          <LayoutRows slide={slide} onSlide={onSlide} />
          <Row label="Page theme" hint="Text and cards switch color automatically to keep contrast.">
            <Seg<SurfaceMode>
              value={slide.surface}
              options={[
                { value: 'deck', label: 'Deck' },
                { value: 'dark', label: 'Dark' },
                { value: 'light', label: 'Light' },
                { value: 'brand', label: 'Brand' },
                { value: 'custom', label: 'Custom' },
              ]}
              onChange={(surface) =>
                onSlide({ surface, surfaceColor: surface === 'custom' ? slide.surfaceColor ?? '#be1e2d' : slide.surfaceColor })
              }
            />
            {slide.surface === 'custom' && (
              <div className="color-row" style={{ marginTop: 8 }}>
                <input
                  type="color"
                  value={slide.surfaceColor ?? '#be1e2d'}
                  onChange={(e) => onSlide({ surfaceColor: e.target.value })}
                  aria-label="Page color"
                />
                <input
                  className="field"
                  defaultValue={slide.surfaceColor ?? '#be1e2d'}
                  key={slide.surfaceColor}
                  onBlur={(e) => /^#[0-9a-f]{6}$/i.test(e.target.value) && onSlide({ surfaceColor: e.target.value })}
                />
              </div>
            )}
          </Row>
          <Row label="Accent" hint="Highlights, glows and line art.">
            <Seg<AccentMode>
              value={slide.accent}
              options={[
                { value: 'neutral', label: 'Neutral' },
                { value: 'brand', label: 'Client brand' },
              ]}
              onChange={(accent) => onSlide({ accent })}
            />
          </Row>
          <Row label="Style" hint={`Now showing: ${LAYER_LABEL[resolveLayer(deck, slide)]}`}>
            <Seg<SlideStyle>
              value={slide.style}
              options={[
                { value: 'auto', label: 'Auto' },
                { value: 'regular', label: 'Regular' },
                { value: 'premium', label: 'Premium' },
                { value: 'immersive', label: 'Immersive' },
              ]}
              onChange={(style) => onSlide({ style })}
            />
          </Row>

          <h4>Background scene</h4>
          <p className="panel-note">The scene shows when this slide uses the Immersive style. Grain also applies to Premium.</p>
          <Row label="Scene">
            <Seg<ScenePreset>
              value={slide.scene.preset}
              options={[
                { value: 'aurora', label: 'Aurora' },
                { value: 'orbs', label: 'Orbs 3D' },
                { value: 'silk', label: 'Silk' },
                { value: 'mesh', label: 'Mesh' },
              ]}
              onChange={(preset) => onSlide({ scene: { ...slide.scene, preset } })}
            />
          </Row>
          {(
            [
              ['grain', 'Grain', 1],
              ['noise', 'Noise / distortion', 1],
              ['intensity', 'Color intensity', 1],
              ['speed', 'Motion speed', 2],
            ] as [keyof Omit<SceneSettings, 'preset'>, string, number][]
          ).map(([key, label, max]) => (
            <div className="slider" key={key}>
              <span>{label}</span>
              <input
                type="range"
                min={0}
                max={max}
                step={0.05}
                value={slide.scene[key]}
                onChange={(e) => onSlide({ scene: { ...slide.scene, [key]: Number(e.target.value) } })}
              />
              <em>{key === 'speed' ? `${slide.scene[key].toFixed(1)}×` : `${Math.round(slide.scene[key] * 100)}%`}</em>
            </div>
          ))}
          <button type="button" className="tool-btn wide" onClick={() => onAllSlides({ scene: slide.scene })}>
            Use this scene on all slides
          </button>

          <h4>Slide</h4>
          <Row label="Visibility">
            <label className="check">
              <input type="checkbox" checked={!slide.hidden} onChange={(e) => onSlide({ hidden: !e.target.checked })} />
              Show this slide in the deck
            </label>
          </Row>
          <div className="slide-actions">
            <button type="button" className="tool-btn" onClick={onDuplicate}>
              <Copy size={14} /> Duplicate slide
            </button>
            <button type="button" className="tool-btn danger" onClick={onDelete}>
              <Trash2 size={14} /> Delete slide
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** Template and borders for blocks that offer them. */
function LayoutRows({ slide, onSlide }: { slide: Slide; onSlide: (patch: Partial<Slide>) => void }) {
  const opts = LAYOUTS[slide.block];
  if (!opts) return null;
  const cur = layoutOf(slide);
  const hint = opts.variants.find((v) => v.value === cur.variant)?.hint;
  return (
    <>
      <Row label="Layout" hint={hint}>
        <Seg<string>
          value={cur.variant}
          options={opts.variants}
          onChange={(variant) => onSlide({ layout: { ...slide.layout, variant } })}
        />
      </Row>
      {opts.art && (
        <Row label="Line art">
          <Seg<'on' | 'off'>
            value={cur.art ? 'on' : 'off'}
            options={[
              { value: 'on', label: 'Show' },
              { value: 'off', label: 'Hide' },
            ]}
            onChange={(v) => onSlide({ layout: { ...slide.layout, art: v === 'on' } })}
          />
        </Row>
      )}
      {opts.borders && (
        <Row label="Borders">
          <Seg<'on' | 'off'>
            value={cur.borders ? 'on' : 'off'}
            options={[
              { value: 'on', label: 'Show' },
              { value: 'off', label: 'Hide' },
            ]}
            onChange={(v) => onSlide({ layout: { ...slide.layout, borders: v === 'on' } })}
          />
        </Row>
      )}
    </>
  );
}

function ClientLogo({ deck, onDeck }: { deck: Deck; onDeck: (next: Deck) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setLogo = (logo: string | undefined) => onDeck({ ...deck, client: { ...deck.client, logo } });
  const upload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      setBusy(true);
      setError(null);
      try {
        const { url } = await api.uploadImage(String(reader.result));
        setLogo(url);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setBusy(false);
      }
    };
    reader.readAsDataURL(file);
  };
  return (
    <>
      <div className="logo-pick">
        {deck.client.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={deck.client.logo} alt={`${deck.client.name} logo`} className="logo-preview" />
        ) : (
          <span className="logo-preview is-empty">No logo</span>
        )}
        <button type="button" className="tool-btn" onClick={() => ref.current?.click()} disabled={busy}>
          {busy ? <Loader2 size={14} className="spin" /> : <ImageUp size={14} />} {deck.client.logo ? 'Replace' : 'Upload'}
        </button>
        {deck.client.logo && (
          <button type="button" className="tool-btn" onClick={() => setLogo(undefined)} aria-label="Remove client logo">
            <Trash2 size={14} />
          </button>
        )}
        <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
      </div>
      {error && <small className="editbar-error">{error}</small>}
    </>
  );
}
