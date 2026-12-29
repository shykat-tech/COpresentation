'use client';

import { applyKit, useBrandKits } from '@/lib/brandKits';
import { LineArtPanel, type ArtSelection } from './LineArtPanel';
import { LINEART_LABELS } from './LineArt';
import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  Check,
  ChevronDown,
  Code2,
  Copy,
  Eye,
  EyeOff,
  Film,
  GalleryHorizontal,
  ImageUp,
  LayoutGrid,
  Loader2,
  PanelRight,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react';
import { CheckCard, FontSelect, Slider, Switch, settingId } from '@/components/controls';
import { api } from '@/lib/api';
import {
  customSceneOf,
  DEFAULT_SCENE,
  DEFAULT_TRANSITION,
  FREE_KEY,
  ITEM_BOX_KEY,
  getAt,
  setAt,
  walkElements,
  type Content,
  type CustomScene,
  type DeckSettings,
  RELATIONSHIP_PRESETS,
  refDisplay,
  resolveLayer,
  settingHiding,
  type AccentMode,
  type CardStyle,
  type AwardsMode,
  type ClienteleMode,
  type Deck,
  type IntroMode,
  type RefDisplay,
  type Relationship,
  type ScenePreset,
  type ServiceLine,
  type Slide,
  type SlideStyle,
  type SlideType,
  SLIDE_TYPES,
  blockSlideType,
  slideType,
  type StyleLayer,
  type TransitionKind,
  type SurfaceMode,
  deckPalette,
  fontById,
  fontFamily,
  shade,
  pageInk,
  type SlideFill,
} from '@pm-deck/shared';
import { cls } from './elements';
import { SelectionSwitch, Tile, Tiles } from './Tiles';
import { HeadlineField, headlinePath, HeadlineSize, headlineText, PageColors, SceneColors } from './MainSettings';
import { SideSwitch, type PanelSide } from './SideSwitch';
import { LAYOUTS, layoutOf } from './layouts';
import { WorksPicker } from './WorksPicker';
import { TemplateRow } from '@/components/templates/TemplateRow';
import { SCENES, stillBackground } from './scenes';
import { SceneCodeDialog } from './SceneCodeDialog';
import { TRANSITIONS } from './transitions';
import { slideTheme } from './theme';
import { notify } from '@/lib/dialog';
import { imageSrc, pickImage } from '@/lib/images';

function Seg<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  // Even rows: up to 4 options side by side (5–6 if the labels are short), otherwise rows of 3.
  const longest = Math.max(...options.map((o) => o.label.length));
  const cols = options.length <= 4 ? options.length : options.length <= 6 && longest <= 6 ? options.length : 3;
  return (
    <div className="seg" role="radiogroup" style={{ '--cols': cols } as CSSProperties}>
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
    <div className="prow" data-setting={settingId(label)}>
      <div className="prow-label" title={hint}>
        {label}
        {hint && <small>{hint}</small>}
      </div>
      {children}
    </div>
  );
}

const LAYER_LABEL: Record<StyleLayer, string> = { regular: 'Regular', premium: 'Premium', immersive: 'Immersive' };
const LAYER_DESC: Record<StyleLayer, string> = {
  regular: 'Clean and flat',
  premium: 'Glow, depth, grain',
  immersive: 'Live WebGL scenes',
};

/** One block of a side panel: a card of its own, numbered 01, 02… (CSS counter), collapsible. */
function Section({
  title,
  sub,
  children,
  open = true,
}: {
  title: string;
  /** A short line under the title: what the block holds, or the client's name. */
  sub?: string;
  children: ReactNode;
  open?: boolean;
}) {
  return (
    <details className="psec" open={open}>
      <summary>
        <span className="psec-title">
          <b>{title}</b>
          {sub && <small>{sub}</small>}
        </span>
        <ChevronDown size={15} className="psec-chev" aria-hidden />
      </summary>
      <div className="psec-body">{children}</div>
    </details>
  );
}

/** A titled group inside a block (Fonts, Slide transitions… inside “Look & type”). */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="pgroup">
      <h4 className="pgroup-title">{title}</h4>
      {children}
    </div>
  );
}

/** Left column: settings for the whole deck. */
export type DeckTab = 'brand' | 'look' | 'fonts' | 'transitions' | 'audience' | 'cases';
export const DECK_TABS: { id: DeckTab; label: string; short: string; sub: string }[] = [
  { id: 'brand', label: 'Client & brand', short: 'Brand', sub: 'Logo, brand kit and the brand color' },
  { id: 'look', label: 'Look', short: 'Look', sub: 'Page theme and style layers for the whole deck' },
  { id: 'fonts', label: 'Fonts', short: 'Fonts', sub: 'The deck’s typography. A text with its own font keeps it.' },
  { id: 'transitions', label: 'Transitions', short: 'Motion', sub: 'How slides change when presenting and in the download' },
  { id: 'audience', label: 'Audience', short: 'Audience', sub: 'Who the pitch is for and what it pitches' },
  { id: 'cases', label: 'Case studies', short: 'Work', sub: 'Switch a project on to add its cover and gallery slides' },
];

/** Deck-wide settings, one tab at a time (shown in the Deck settings dialog). */
export function DeckPanel({
  deck,
  tab,
  onDeck,
  onDeckChange,
  beforeChange,
  onGoTo,
  onPreview,
}: {
  tab: DeckTab;
  deck: Deck;
  onDeck: (next: Deck) => void;
  /** Change the deck from its latest state (Switch template, after async work). */
  onDeckChange?: (change: (d: Deck) => Deck) => void;
  /** Save pending edits first (before a version is kept or the deck is copied). */
  beforeChange?: () => Promise<void>;
  onGoTo?: (slideId: string) => void;
  /** Play the transition into the current slide on the canvas. */
  onPreview?: () => void;
}) {
  const transition = deck.theme.transition ?? DEFAULT_TRANSITION;
  const setTransition = (patch: Partial<typeof transition>) => setTheme({ transition: { ...transition, ...patch } });
  const setTheme = (patch: Partial<Deck['theme']>) => onDeck({ ...deck, theme: { ...deck.theme, ...patch } });
  const setFonts = (patch: { display?: string; body?: string }) => {
    const fonts = { ...deck.theme.fonts, ...patch };
    if (!fonts.display) delete fonts.display;
    if (!fonts.body) delete fonts.body;
    setTheme({ fonts: Object.keys(fonts).length ? fonts : undefined });
  };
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
    const services = on
      ? Array.from(new Set([...deck.settings.services, s]))
      : deck.settings.services.filter((x) => x !== s);
    if (services.length) setSettings({ services });
  };

  // One pane per tab of the Deck settings dialog (DeckSettingsDialog).
  const panes: Record<DeckTab, ReactNode> = {
    brand: (
      <>

        <Row label="Client logo" hint="Shown on the cover, the contact slide and the dashboard.">
          <ClientLogo deck={deck} onDeck={onDeck} />
        </Row>
        <BrandKitRow deck={deck} onDeck={onDeck} />
        <Row label="Brand colors" hint="Primary drives brand themes and accents. All of them show as swatches in the color pickers.">
          <BrandColors deck={deck} onBrand={(brand) => setTheme({ brand })} />
        </Row>
      </>
    ),
    look: (
      <>
        {onDeckChange && <TemplateRow deck={deck} onDeck={onDeckChange} beforeChange={beforeChange} />}
        <Row label="Default page theme" hint="Slides set to “Deck” follow this.">
          <Seg
            value={deck.theme.base}
            options={[
              { value: 'dark', label: 'Dark' },
              { value: 'light', label: 'Light' },
            ]}
            onChange={(base) => setTheme({ base })}
          />
        </Row>
        <Row label="Style layers" hint="Combine layers. Regular is always on.">
          <div className="ccards">
            {(['regular', 'premium', 'immersive'] as StyleLayer[]).map((l) => (
              <CheckCard
                key={l}
                title={LAYER_LABEL[l]}
                desc={LAYER_DESC[l]}
                art={<span className={`layer-art layer-art-${l}`} />}
                checked={l === 'regular' || deck.theme.layers.includes(l)}
                locked={l === 'regular'}
                onChange={(on) => toggleLayer(l, on)}
              />
            ))}
          </div>
        </Row>
        <Row label="Line art colors" hint="Every drawing in the deck uses these unless it has its own (right panel). Auto = the slide's colors.">
          <ArtLookControls
            deck={deck}
            look={deck.theme.artColors ? { colors: { line: deck.theme.artColors.line, accent: deck.theme.artColors.accent }, weight: deck.theme.artColors.weight } : {}}
            auto={{ line: deck.theme.base === 'light' ? '#0d0d0f' : '#f2f2f3', accent: deck.theme.brand.primary, weight: 1 }}
            autoHint="Auto = the slide's text / accent color"
            onChange={({ colors, weight }) => {
              const next = { ...colors, ...(weight !== undefined && { weight }) };
              setTheme({ artColors: Object.keys(next).length ? next : undefined });
            }}
          />
        </Row>
        <Row label="Content slides use" hint="Covers and dividers get the strongest layer; budget and terms stay calm.">
          <Seg
            value={deck.theme.defaultLayer}
            options={deck.theme.layers.map((l) => ({ value: l, label: LAYER_LABEL[l] }))}
            onChange={(defaultLayer) => setTheme({ defaultLayer })}
          />
        </Row>

      </>
    ),
    fonts: (
      <>

        <FontPairs deck={deck} onPick={(display, body) => setTheme({ fonts: display || body ? { ...(display && { display }), ...(body && { body }) } : undefined })} />
        <Row label="Heading font" hint="Titles, big numbers, covers.">
          <FontSelect
            label="Heading font"
            value={deck.theme.fonts?.display}
            empty="Poppins (default)"
            onChange={(display) => setFonts({ display })}
          />
        </Row>
        <Row label="Text font" hint="Body text, labels, buttons.">
          <FontSelect
            label="Text font"
            value={deck.theme.fonts?.body}
            empty="Inter Tight (default)"
            onChange={(body) => setFonts({ body })}
          />
        </Row>
      </>
    ),
    transitions: (
      <>

        <TransitionPicker value={transition.kind} onChange={(kind) => setTransition({ kind })} />
        {transition.kind !== 'cut' && (
          <div className="ui-sliders">
            <Slider
              label="Duration"
              value={transition.duration}
              min={0.3}
              max={2}
              step={0.1}
              def={DEFAULT_TRANSITION.duration}
              unit="seconds"
              onChange={(duration) => setTransition({ duration })}
            />
          </div>
        )}
        <div className="switches gap-top">
          <Switch
            label="One continuous background"
            hint="Live scenes keep running between slides and blend into the next one, instead of starting again."
            checked={transition.continuous}
            onChange={(continuous) => setTransition({ continuous })}
          />
        </div>
        {onPreview && (
          <button type="button" className="tool-btn wide" onClick={onPreview}>
            <Play size={14} /> Preview on this slide
          </button>
        )}
      </>
    ),
    audience: (
      <>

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
        <Row label="Intro" hint="Long = hero + about · Short = hero only · Custom = hero + your own about">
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
              { value: 'international', label: 'International' },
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

        <Group title="Services pitched">

        <div className="switches">
          {(['tech', 'design'] as ServiceLine[]).map((sv) => {
            const on = deck.settings.services.includes(sv);
            const last = on && deck.settings.services.length === 1;
            return (
              <Switch
                key={sv}
                label={sv === 'tech' ? 'Tech' : 'Creative'}
                hint={sv === 'tech' ? 'Web, apps, e-commerce' : 'Brand, art direction'}
                checked={on}
                disabled={last}
                why="At least one service is pitched: switch the other one on first."
                onChange={(v) => toggleService(sv, v)}
              />
            );
          })}
        </div>
        </Group>
      </>
    ),
    cases: (
      <>

        <WorksPicker deck={deck} onDeck={onDeck} onGoTo={onGoTo} />
      </>
    ),
  };
  return <div className="deck-pane">{panes[tab]}</div>;
}

/** Right column: settings for the slide on the canvas. */
export function SlidePanel({
  deck,
  slide,
  number,
  total,
  shown,
  onSetShown,
  onSlide,
  onBackgroundOnAll,
  onDeck,
  onDuplicate,
  onDelete,
  onUndo,
  onPreview,
  onSettings,
  onClose,
  art,
  selSlot,
  onSide,
  onContent,
}: {
  /** To the deck's settings (the switch at the top). */
  onSide: (side: PanelSide) => void;
  /** Change the slide's content from its latest state. */
  onContent: (change: (content: Content) => Content) => void;
  /** Where the canvas's selection puts its settings ("Selected", drawn by EditBar through a portal). */
  selSlot?: (el: HTMLElement | null) => void;
  /** Hide the panel (its own toggle, in the header; the tab on the canvas's right edge brings it back). */
  onClose?: () => void;
  /** The line drawing selected on the canvas: its options show at the top. */
  art?: ArtSelection | null;
  /** Change a deck setting from the slide panel (e.g. awards shown in full). */
  onSettings?: (patch: Partial<DeckSettings>) => void;
  deck: Deck;
  slide: Slide;
  number: number;
  total: number;
  /** Whether the slide is in the deck (not hidden by hand or by a deck setting). */
  shown: boolean;
  onSetShown: (shown: boolean) => void;
  onSlide: (patch: Partial<Slide>) => void;
  /** Put this slide's background on every slide, whatever its type. */
  onBackgroundOnAll: () => void;
  /** Change the deck as a whole (custom scenes live on the deck theme). */
  onDeck?: (change: (d: Deck) => Deck) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  /** Offer a 10-second undo for something removed here. */
  onUndo?: (text: string, undo: () => void) => void;
  onPreview?: () => void;
}) {
  const gate = settingHiding(deck, slide);
  const s = { ...slide, scene: { ...DEFAULT_SCENE, ...(typeof slide.scene === 'object' ? slide.scene : {}) } };
  /** The custom scene dialog: 'new', or the id of the scene being edited. */
  const [sceneDialog, setSceneDialog] = useState<string | null>(null);
  const own = customSceneOf(deck, s.scene);
  /** Add or update one of the deck's custom scenes and show it on this slide. */
  const saveScene = (sc: CustomScene) =>
    onDeck?.((d) => {
      const list = d.theme.scenes ?? [];
      const scenes = list.some((x) => x.id === sc.id) ? list.map((x) => (x.id === sc.id ? sc : x)) : [...list, sc];
      return {
        ...d,
        theme: { ...d.theme, scenes },
        slides: d.slides.map((x) =>
          x.id === slide.id ? { ...x, scene: { ...DEFAULT_SCENE, ...x.scene, preset: 'custom', custom: sc.id } } : x,
        ),
      };
    });
  /** Take a custom scene out of the deck; slides that used it go back to the default scene. */
  const removeScene = (id: string) => {
    const scene = deck.theme.scenes?.find((x) => x.id === id);
    if (!scene) return;
    const users = new Map(deck.slides.filter((x) => x.scene?.preset === 'custom' && x.scene.custom === id).map((x) => [x.id, x.scene]));
    onDeck?.((d) => ({
      ...d,
      theme: { ...d.theme, scenes: (d.theme.scenes ?? []).filter((x) => x.id !== id) },
      slides: d.slides.map((x) => {
        if (x.scene?.preset !== 'custom' || x.scene.custom !== id) return x;
        const { custom: _custom, ...rest } = x.scene;
        return { ...x, scene: { ...rest, preset: DEFAULT_SCENE.preset } };
      }),
    }));
    onUndo?.(`Removed the scene “${scene.name}”`, () =>
      onDeck?.((d) => ({
        ...d,
        theme: { ...d.theme, scenes: [...(d.theme.scenes ?? []).filter((x) => x.id !== id), scene] },
        // The slides that used it, unless they got another scene since.
        slides: d.slides.map((x) => (users.has(x.id) && x.scene?.preset === DEFAULT_SCENE.preset ? { ...x, scene: users.get(x.id) ?? x.scene } : x)),
      })),
    );
  };
  const immersive = resolveLayer(deck, s) === 'immersive';
  const deckTransition = TRANSITIONS.find((t) => t.value === (deck.theme.transition ?? DEFAULT_TRANSITION).kind)?.label;
  return (
    <aside className="panel panel-right panel-blocks inspector" aria-label="Slide settings">
      <SideSwitch side="slide" onSide={onSide} onClose={onClose} />
      <SelectionSwitch slot={selSlot} art={
        art && (
        <Section key="line-art" title="Line art" sub={art.el.art ? art.el.art.name : LINEART_LABELS[art.el.name]}>
          <ArtColors deck={deck} slide={slide} sel={art} />
          <LineArtPanel
            sel={art}
            arts={deck.theme.arts}
            accent={deck.theme.brand.primary}
            onArts={(arts) => onDeck?.((d) => ({ ...d, theme: { ...d.theme, arts } }))}
          />
        </Section>
      )
      }>
      <section className="psec is-static slide-head" aria-label="This slide">
        <header className="psec-head">
          <span className="psec-title">
            <b>
              Slide {!shown && <em className="tag-hidden">Hidden</em>}
            </b>
            <small>
              {number} of {total}
            </small>
          </span>
          <span className="psec-acts">
            <button
              type="button"
              className={cls('icon-btn', !shown && 'on')}
              onClick={() => onSetShown(!shown)}
              aria-pressed={!shown}
              title={shown ? 'Hide this slide from the deck' : 'Show this slide in the deck'}
              aria-label={shown ? 'Hide slide' : 'Show slide'}
            >
              {shown ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            <button type="button" className="icon-btn" onClick={onDuplicate} title="Duplicate slide" aria-label="Duplicate slide">
              <Copy size={16} />
            </button>
            <button type="button" className="icon-btn danger" onClick={onDelete} title="Delete slide" aria-label="Delete slide">
              <Trash2 size={16} />
            </button>
          </span>
        </header>
        {!shown && <div className="psec-body">
                  <p className="panel-hidden-note">
            {gate && !slide.hidden
              ? `${gate.reason}, so this slide is left out. Show turns it back on.`
              : 'Left out when presenting and in the client download.'}
          </p>
        </div>}
      </section>


        {deck.template && <NewDeckRole slide={s} onSlide={onSlide} />}
        {/* Colors are changed most: always in sight. */}
        <div className="fold-top">{immersive ? <SceneColors deck={deck} slide={s} onSlide={onSlide} /> : <PageColors deck={deck} slide={s} onSlide={onSlide} />}</div>
        <Tiles key={slide.block} memory="slide" label="Slide settings">
          <Tile
            name="background"
            section="background"
            title="Background"
            now={immersive ? (s.scene.preset === 'custom' ? (own?.name ?? 'Your own') : SCENES.find((x) => x.value === s.scene.preset)?.label) : 'Plain'}
            icon={<i style={{ background: immersive ? stillBackground(s.scene.preset, slideTheme(deck, slide).scene) : (slideTheme(deck, slide).vars as Record<string, string>)['--bg'] }} />}
          >
            <div className="main-set" data-setting="scene">
          <ScenePicker
            deck={deck}
            slide={slide}
            value={immersive ? s.scene.preset : null}
            custom={immersive ? own?.id : undefined}
            onPlain={() => onSlide({ style: resolveLayer(deck, { ...s, style: 'auto' }) === 'immersive' ? 'premium' : 'auto' })}
            onChange={(preset) => {
              const { custom: _custom, ...rest } = s.scene;
              onSlide({ scene: { ...rest, preset }, ...(immersive ? {} : { style: 'immersive' }) });
            }}
            onCustom={(custom) => onSlide({ scene: { ...s.scene, preset: 'custom', custom }, ...(immersive ? {} : { style: 'immersive' }) })}
            onAdd={onDeck ? () => setSceneDialog('new') : undefined}
          />
          {immersive && own && onDeck && (
            <div className="scene-own-actions">
              <button type="button" className="tool-btn" onClick={() => setSceneDialog(own.id)}>
                <Pencil size={13} /> Edit code
              </button>
              <button type="button" className="tool-btn" onClick={() => removeScene(own.id)}>
                <Trash2 size={13} /> Remove
              </button>
            </div>
          )}
          {sceneDialog && (
            <SceneCodeDialog
              deck={deck}
              slide={slide}
              scene={sceneDialog === 'new' ? undefined : deck.theme.scenes?.find((x) => x.id === sceneDialog)}
              onClose={() => setSceneDialog(null)}
              onSave={(sc) => {
                saveScene(sc);
                setSceneDialog(null);
              }}
            />
          )}
            </div>
            {immersive && <PageColors deck={deck} slide={s} onSlide={onSlide} />}
            <PagePicture slide={s} onSlide={onSlide} />
            {immersive && (
              <details className="fold-more">
                <summary>
                  Fine-tune <ChevronDown size={14} aria-hidden />
                </summary>
                <p className="fold-hint">Drag the background on the slide to move it, scroll to resize it.</p>
          <div className="ui-sliders">
            {(
              [
                ['intensity', 'Intensity', 1],
                ['noise', NOISE_LABEL[s.scene.preset] ?? 'Distortion', 1],
                ['speed', 'Speed', 2],
                ['grain', 'Grain', 1],
                ['mouse', 'Mouse', 1],
              ] as [SliderKey, string, number][]
            ).map(([key, label, max]) => (
              <Slider
                key={key}
                setting={`scene-${key}`}
                label={label}
                value={s.scene[key]}
                max={max}
                def={DEFAULT_SCENE[key]}
                unit={key === 'speed' ? 'times' : 'percent'}
                onChange={(v) => onSlide({ scene: { ...s.scene, [key]: v } })}
              />
            ))}
            <Slider
              setting="scene-size"
              label="Size"
              value={s.scene.zoom ?? 1}
              min={0.3}
              max={3}
              step={0.05}
              def={1}
              unit="times"
              onChange={(zoom) => onSlide({ scene: { ...s.scene, zoom } })}
            />
          </div>
          {(s.scene.x || s.scene.y) && (
            <button
              type="button"
              className="tool-btn wide"
              onClick={() => {
                const scene = { ...s.scene };
                delete scene.x;
                delete scene.y;
                onSlide({ scene });
              }}
            >
              Center the scene
            </button>
          )}
              </details>
            )}
          <button type="button" className="tool-btn wide quiet" onClick={onBackgroundOnAll} title="Every slide of the deck, whatever its type: scene, page color and page picture. Texts stay.">
            Use this background on all slides
          </button>
          </Tile>
          {headlinePath(slide.content) && (
            <Tile name="headline" section="headline" icon={<Type size={18} strokeWidth={1.6} />} title="Headline" now={headlineText(slide.content)}>
              <HeadlineField slide={slide} onContent={onContent} />
              <HeadlineSize slide={slide} onContent={onContent} />
            </Tile>
          )}
          {(LAYOUTS[slide.block] || moved(slide.content)) && (
            <Tile name="layout" section="layout" icon={<LayoutGrid size={18} strokeWidth={1.6} />} title="Layout" now={LAYOUTS[slide.block]?.variants.find((v) => v.value === layoutOf(slide).variant)?.label ?? 'Moved by hand'}>
              <div className="main-set">
          {slide.block === 'awards' && deck.settings.awards === 'minimal' && (
            <div className="panel-note">
              <p>
                Awards are set to <strong>Minimal</strong> (one line each) for this deck, so these layouts don’t apply.
              </p>
              {onSettings && (
                <button type="button" className="tool-btn wide" onClick={() => onSettings({ awards: 'full' })}>
                  Show full awards
                </button>
              )}
            </div>
          )}
                <LayoutRows slide={s} onSlide={onSlide} />
              </div>
          {moved(slide.content) && (
            <button
              type="button"
              className="tool-btn wide"
              onClick={() => onSlide({ content: unmove(slide.content) })}
              title="Put every element that was dragged, resized or rotated back where the layout places it"
            >
              Reset positions
            </button>
          )}
            </Tile>
          )}
          {CARD_BLOCKS.has(s.block) && (
            <Tile name="cards" section="cards" icon={<GalleryHorizontal size={18} strokeWidth={1.6} />} title="Cards" now={s.cards && Object.keys(s.cards).length ? 'Own look' : 'Template'}>
              <CardRows slide={s} onSlide={onSlide} />
            </Tile>
          )}
          <Tile name="appearance" section="appearance" icon={<Sparkles size={18} strokeWidth={1.6} />} title="Style" now={`${LAYER_LABEL[resolveLayer(deck, s)]}, ${s.accent === 'brand' ? 'brand accent' : 'neutral'}`}>
            <InlineRow label="Accent" hint="Highlights, glows and line art.">
              <Seg<AccentMode>
                value={s.accent}
                options={[
                  { value: 'neutral', label: 'Neutral' },
                  { value: 'brand', label: 'Brand' },
                ]}
                onChange={(accent) => onSlide({ accent })}
              />
            </InlineRow>
            <InlineRow label="Style" hint={`Now showing: ${LAYER_LABEL[resolveLayer(deck, s)]}`}>
              <select className="field select" value={s.style} onChange={(e) => onSlide({ style: e.target.value as SlideStyle })}>
                <option value="auto">Auto ({LAYER_LABEL[resolveLayer(deck, { ...s, style: 'auto' })]})</option>
                <option value="regular">Regular</option>
                <option value="premium">Premium</option>
                <option value="immersive">Immersive</option>
              </select>
            </InlineRow>
          </Tile>
          <Tile name="slide" section="slide" icon={<Film size={18} strokeWidth={1.6} />} title="Motion" now={slide.label}>
          <InlineRow label="Name" hint="Shown in the slide list.">
        <input
          className="panel-title-input"
          key={slide.id}
          defaultValue={slide.label}
          aria-label="Slide name"
          data-setting="slide-name"
          title="Slide name (shown in the slide list)"
          onBlur={(e) => {
            const label = e.target.value.trim();
            if (label && label !== slide.label) onSlide({ label });
            else e.target.value = slide.label;
          }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
          </InlineRow>
        <InlineRow label="Type" hint="Title, section break, body or closing. Templates style each type; design changes can go to every slide of a type.">
          <select
            className="field select"
            value={slideType(slide)}
            onChange={(e) => {
              const type = e.target.value as SlideType;
              onSlide({ type: type === blockSlideType(slide.block) ? undefined : type });
            }}
          >
            {SLIDE_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </InlineRow>
            <InlineRow label="Transition" hint="How this slide comes in when presenting.">
              <div className="inline-pair">
                <select
                  className="field select"
                  value={slide.transition ?? 'deck'}
                  onChange={(e) => {
                    const v = e.target.value as TransitionKind | 'deck';
                    onSlide({ transition: v === 'deck' ? undefined : v });
                  }}
                >
                  <option value="deck">Deck ({deckTransition})</option>
                  {TRANSITIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
                {onPreview && (
                  <button type="button" className="icon-btn" onClick={onPreview} title="Preview the transition" aria-label="Preview the transition">
                    <Play size={14} />
                  </button>
                )}
              </div>
            </InlineRow>
          </Tile>
        </Tiles>
      </SelectionSwitch>
    </aside>
  );
}

/** A picture behind the whole slide, over its page color: add, replace, fade, switch off. */
function PagePicture({ slide, onSlide }: { slide: Slide; onSlide: (patch: Partial<Slide>) => void }) {
  const [busy, setBusy] = useState(false);
  const bg = slide.bg?.src ? slide.bg : null;
  const pick = async () => {
    const file = await pickImage();
    if (!file) return;
    setBusy(true);
    try {
      // The grain belongs to the template's own picture.
      onSlide({ bg: { src: await imageSrc(file), opacity: 1, tone: bg?.tone } });
    } catch {
      void notify({ title: 'Could not use that picture', message: 'The file could not be read. Try another one.' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <InlineRow label="Page picture" hint="A picture behind the whole slide, over its page color.">
        {bg ? (
          <div className="page-pic">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={bg.src} alt="" className={cls(bg.hidden && 'is-off')} />
            <button type="button" className="tool-btn" onClick={() => void pick()} disabled={busy}>
              {busy ? <Loader2 size={13} className="spin" /> : <ImageUp size={13} />} Replace
            </button>
            <button
              type="button"
              className="icon-btn"
              title={bg.hidden ? 'Show the picture' : 'Hide the picture'}
              aria-label={bg.hidden ? 'Show the picture' : 'Hide the picture'}
              onClick={() => onSlide({ bg: { ...bg, hidden: !bg.hidden || undefined, tone: bg.hidden ? bg.tone : (pageInk(slide) ?? bg.tone) } })}
            >
              {bg.hidden ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
            <button type="button" className="icon-btn" title="Remove the picture" aria-label="Remove the picture" onClick={() => onSlide({ bg: undefined })}>
              <Trash2 size={14} />
            </button>
          </div>
        ) : (
          <button type="button" className="tool-btn" onClick={() => void pick()} disabled={busy}>
            {busy ? <Loader2 size={13} className="spin" /> : <ImageUp size={13} />} Add a picture
          </button>
        )}
      </InlineRow>
      {bg && !bg.hidden && (
        <Slider label="Picture opacity" value={bg.opacity ?? 1} max={1} def={1} unit="percent" onChange={(opacity) => onSlide({ bg: { ...bg, opacity } })} />
      )}
    </>
  );
}

/** Templates: what the deck builder does with this page in a new deck. */
function NewDeckRole({ slide, onSlide }: { slide: Slide; onSlide: (patch: Partial<Slide>) => void }) {
  if (!slide.fixed) return null;
  const mode = slide.fill?.mode ?? 'write';
  return (
    <section className="psec is-static insp-sec" data-section="new-deck">
      <h4 className="insp-title">In new decks</h4>
      <InlineRow label="This page" hint="What happens to it when someone makes a deck from this template.">
        <select className="field select" value={mode} onChange={(e) => onSlide({ fill: { ...slide.fill, mode: e.target.value as SlideFill['mode'] } })}>
          <option value="write">Claude writes it</option>
          <option value="keep">Stays as it is</option>
          <option value="references">Shows references</option>
        </select>
      </InlineRow>
      {mode === 'write' && (
        <textarea
          key={slide.id}
          className="field"
          rows={3}
          defaultValue={slide.fill?.guide ?? ''}
          placeholder="What this page is for, e.g. “The three audiences: what each asks and where they land”"
          aria-label="What Claude writes here"
          onBlur={(e) => e.target.value !== (slide.fill?.guide ?? '') && onSlide({ fill: { mode, guide: e.target.value.trim() || undefined } })}
        />
      )}
    </section>
  );
}

/** Label on the left, the control on the right (the inspector's compact rows); the hint is a tooltip. */
function InlineRow({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="irow" data-setting={settingId(label)}>
      <span className="irow-label" title={hint}>
        {label}
      </span>
      <div className="irow-ctl">{children}</div>
    </div>
  );
}

/** Fonts → pairings: a heading + text font chosen together, each card drawn in its own fonts. */
export const FONT_PAIRS: { name: string; display?: string; body?: string }[] = [
  { name: 'Studio', display: undefined, body: undefined },
  { name: 'Editorial', display: 'fraunces', body: 'inter-tight' },
  { name: 'Tech', display: 'space-grotesk', body: 'inter-tight' },
  { name: 'Modern', display: 'sora', body: 'dm-sans' },
  { name: 'Luxury', display: 'playfair-display', body: 'manrope' },
  { name: 'Bold', display: 'unbounded', body: 'plus-jakarta-sans' },
];
function FontPairs({ deck, onPick }: { deck: Deck; onPick: (display?: string, body?: string) => void }) {
  const cur = deck.theme.fonts ?? {};
  const fam = (id: string | undefined, fallback: string) => fontFamily(id) ?? fallback;
  return (
    <div className="prow" data-setting="font-pairings">
      <div className="prow-label">
        Pairings
        <small>A heading and a text font that work together. Fine-tune each below.</small>
      </div>
      <div className="font-pairs" role="radiogroup" aria-label="Font pairings">
        {FONT_PAIRS.map((p) => {
          const on = (cur.display ?? undefined) === p.display && (cur.body ?? undefined) === p.body;
          return (
            <button
              key={p.name}
              type="button"
              role="radio"
              aria-checked={on}
              className={cls('font-pair', on && 'on')}
              onClick={() => onPick(p.display, p.body)}
            >
              <span className="font-pair-aa" style={{ fontFamily: fam(p.display, "'Poppins', sans-serif") }}>
                Aa
              </span>
              <span className="font-pair-text">
                <b>{p.name}</b>
                <small style={{ fontFamily: fam(p.body, "'Inter Tight Variable', sans-serif") }}>
                  {fontById(p.display)?.label ?? 'Poppins'} + {fontById(p.body)?.label ?? 'Inter Tight'}
                </small>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Brand → colors: primary (always) + optional secondary and neutral, each a swatch + hex. */
function BrandColors({ deck, onBrand }: { deck: Deck; onBrand: (b: Deck['theme']['brand']) => void }) {
  const brand = deck.theme.brand;
  const ROWS = [
    { key: 'primary', label: 'Primary' },
    { key: 'secondary', label: 'Secondary' },
    { key: 'neutral', label: 'Neutral' },
  ] as const;
  const set = (key: 'primary' | 'secondary' | 'neutral', v: string | undefined) => {
    const next = { ...brand, [key]: v };
    if (!v) delete next[key];
    onBrand(next as Deck['theme']['brand']);
  };
  return (
    <div className="brand-colors">
      {ROWS.map(({ key, label }) => {
        const v = brand[key];
        return (
          <div key={key} className="brand-color">
            <span className="brand-color-label">{label}</span>
            {v ? (
              <>
                <ColorField value={v} label={`${label} brand color`} onChange={(hex) => set(key, hex)} />
                {key !== 'primary' && (
                  <button type="button" className="icon-btn" onClick={() => set(key, undefined)} aria-label={`Remove ${label.toLowerCase()} color`} title="Remove">
                    <Trash2 size={13} />
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                className="brand-color-add"
                onClick={() => set(key, key === 'neutral' ? '#1c1c21' : shade(brand.primary, -0.35))}
              >
                + Add {label.toLowerCase()}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

type ArtLook = { colors?: { line?: string; accent?: string }; weight?: number };

/** Line art → colors: lines and accent (Auto = the deck's line-art colors, else the slide's), swatches, weight. */
function ArtColors({ deck, slide, sel }: { deck: Deck; slide: Slide; sel: ArtSelection }) {
  const { el, set } = sel;
  const vars = slideTheme(deck, slide).vars as Record<string, string>;
  const def = deck.theme.artColors;
  return (
    <ArtLookControls
      deck={deck}
      look={el}
      auto={{ line: def?.line ?? vars['--fg'], accent: def?.accent ?? vars['--accent'], weight: def?.weight ?? 1 }}
      autoHint={def?.line || def?.accent ? "Auto = the deck's line-art colors (Look tab)" : "Auto = the slide's colors"}
      onChange={({ colors, weight }) => {
        const { colors: _c, weight: _w, ...rest } = el;
        set({ ...rest, ...(colors && { colors }), ...(weight !== undefined && { weight }) });
      }}
    />
  );
}

/** Colors + weight for line art: one drawing (right panel) or the deck default (Look tab). */
function ArtLookControls({
  deck,
  look,
  auto,
  autoHint,
  onChange,
}: {
  deck: Deck;
  look: ArtLook;
  /** What Auto shows (to seed Custom) and the weight's default. */
  auto: { line?: string; accent?: string; weight: number };
  autoHint: string;
  onChange: (next: ArtLook) => void;
}) {
  const colors = look.colors ?? {};
  const emit = (nextColors: ArtLook['colors'], weight = look.weight) =>
    onChange({
      colors: nextColors && Object.keys(nextColors).length ? nextColors : undefined,
      weight,
    });
  const setColor = (key: 'line' | 'accent', v: string | undefined) => {
    const next = { ...colors, [key]: v };
    if (!v) delete next[key];
    emit(next);
  };
  const swatches = [...new Set([...deckPalette(deck), '#ffffff', '#111114', '#8b7cff', '#3b82f6', '#22c55e', '#f59e0b', '#ef4444'])]
    .filter((c) => /^#[0-9a-f]{6}$/i.test(c))
    .slice(0, 10);
  const row = (key: 'line' | 'accent', label: string, seed: string | undefined) => {
    const v = colors[key];
    return (
      <>
        <InlineRow label={label} hint={autoHint}>
          <Seg<'auto' | 'own'>
            value={v ? 'own' : 'auto'}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'own', label: 'Custom' },
            ]}
            onChange={(m) => setColor(key, m === 'auto' ? undefined : v ?? (seed && /^#[0-9a-f]{6}$/i.test(seed) ? seed : '#8b7cff'))}
          />
        </InlineRow>
        {v && (
          <InlineRow label="">
            <div className="art-colors-pick">
              <ColorField value={v} label={`${label} color`} onChange={(hex) => setColor(key, hex)} />
              <div className="art-swatches">
                {swatches.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={cls(v.toLowerCase() === c.toLowerCase() && 'on')}
                    style={{ background: c }}
                    onClick={() => setColor(key, c)}
                    title={c}
                    aria-label={`${label} ${c}`}
                  />
                ))}
              </div>
            </div>
          </InlineRow>
        )}
      </>
    );
  };
  return (
    <div className="art-colors">
      {row('line', 'Lines', auto.line)}
      {row('accent', 'Accent', auto.accent)}
      <Slider
        label="Line weight"
        value={look.weight ?? auto.weight}
        min={0.5}
        max={3}
        step={0.1}
        def={auto.weight}
        unit="times"
        onChange={(w) => emit(look.colors, Math.abs(w - auto.weight) < 0.001 ? undefined : Math.round(w * 100) / 100)}
      />
    </div>
  );
}

/** A color swatch + its hex code. */
function ColorField({ value, label, onChange }: { value: string; label: string; onChange: (hex: string) => void }) {
  return (
    <div className="color-row">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
      <input
        className="field"
        defaultValue={value}
        key={value}
        aria-label={`${label} hex`}
        onBlur={(e) => /^#[0-9a-f]{6}$/i.test(e.target.value) && onChange(e.target.value)}
      />
    </div>
  );
}


type SliderKey = 'grain' | 'noise' | 'speed' | 'intensity' | 'mouse';
/** What the noise slider does in each scene. */
const NOISE_LABEL: Partial<Record<ScenePreset, string>> = {
  drift: 'Wind',
  halo: 'Ring distortion',
  horizon: 'Atmosphere',
  reeded: 'Bend',
  threads: 'Waviness',
  tide: 'Swell',
  blocks: 'Height',
  pulse: 'Ripples',
};

/** Transition tiles, each with a small looping demo of the effect. */
function TransitionPicker({ value, onChange }: { value: TransitionKind; onChange: (kind: TransitionKind) => void }) {
  return (
    <div className="scene-grid trans-grid" role="radiogroup" aria-label="Transition">
      {TRANSITIONS.map((t) => (
        <button
          key={t.value}
          type="button"
          role="radio"
          aria-checked={value === t.value}
          className={cls('scene-tile', value === t.value && 'on')}
          onClick={() => onChange(t.value)}
          title={`${t.label}: ${t.desc}`}
        >
          <span className={`scene-tile-art trans-art trans-${t.value}`} aria-hidden>
            <i />
            {value === t.value && (
              <span className="scene-tile-check">
                <Check size={11} strokeWidth={3} />
              </span>
            )}
          </span>
          <span className="scene-tile-label">{t.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Scene tiles: a still picture of each scene in this slide's colors. */
function ScenePicker({
  deck,
  slide,
  value,
  custom,
  onChange,
  onCustom,
  onAdd,
  onPlain,
}: {
  /** No live scene: just the page color. */
  onPlain: () => void;
  deck: Deck;
  slide: Slide;
  /** null = no live scene on this slide. */
  value: ScenePreset | null;
  /** The deck custom scene this slide shows (when value is 'custom' and it still exists). */
  custom?: string;
  onChange: (preset: Exclude<ScenePreset, 'custom'>) => void;
  onCustom: (id: string) => void;
  /** Opens the dialog for a new custom scene; unset = no add tile. */
  onAdd?: () => void;
}) {
  const colors = slideTheme(deck, slide).scene;
  const mine = deck.theme.scenes ?? [];
  // A custom scene that was removed shows as the default one.
  const on = value === 'custom' && !custom ? DEFAULT_SCENE.preset : value;
  return (
    <div className="scene-grid" role="radiogroup" aria-label="Background">
      <button type="button" role="radio" aria-checked={on === null} className={cls('scene-tile', on === null && 'on')} onClick={onPlain} title="Just the page color">
        <span className="scene-tile-art" style={{ background: (slideTheme(deck, slide).vars as Record<string, string>)['--bg'] }} />
        <span className="scene-tile-label">Plain</span>
      </button>
      {SCENES.map((sc) => (
        <button
          key={sc.value}
          type="button"
          role="radio"
          aria-checked={on === sc.value}
          className={cls('scene-tile', on === sc.value && 'on')}
          onClick={() => onChange(sc.value)}
          title={`${sc.label}: ${sc.desc}`}
        >
          <span className="scene-tile-art" style={{ background: stillBackground(sc.value, colors) }}>
            {on === sc.value && (
              <span className="scene-tile-check" aria-hidden>
                <Check size={11} strokeWidth={3} />
              </span>
            )}
          </span>
          <span className="scene-tile-label">{sc.label}</span>
        </button>
      ))}
      {mine.map((sc) => (
        <button
          key={sc.id}
          type="button"
          role="radio"
          aria-checked={custom === sc.id}
          className={cls('scene-tile', custom === sc.id && 'on')}
          onClick={() => onCustom(sc.id)}
          title={`${sc.name}: your own HTML scene`}
        >
          <span className="scene-tile-art scene-tile-own" style={{ background: stillBackground('custom', colors) }}>
            <Code2 size={16} aria-hidden />
            {custom === sc.id && (
              <span className="scene-tile-check" aria-hidden>
                <Check size={11} strokeWidth={3} />
              </span>
            )}
          </span>
          <span className="scene-tile-label">{sc.name}</span>
        </button>
      ))}
      {onAdd && (
        <button type="button" className="scene-tile scene-tile-add" onClick={onAdd} title="Upload your own HTML scene">
          <span className="scene-tile-art" aria-hidden>
            <Plus size={16} />
          </span>
          <span className="scene-tile-label">Your own</span>
        </button>
      )}
    </div>
  );
}

/** Template and borders for blocks that offer them. */
/** Template elements (not inserted ones) that were dragged, resized or rotated. */
function movedPaths(content: Content): string[] {
  const out: string[] = [];
  walkElements(content, (el, path) => {
    if (el.box && !el.lock && !path.startsWith(`${FREE_KEY}.`)) out.push(path);
  });
  return out;
}
/** Cards / items moved or resized as one. */
function movedItems(node: unknown, path = '', out: string[] = []): string[] {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) node.forEach((n, i) => movedItems(n, path ? `${path}.${i}` : String(i), out));
  else if (!('kind' in node)) {
    if (ITEM_BOX_KEY in node && path) out.push(path);
    for (const [k, v] of Object.entries(node)) if (k !== FREE_KEY) movedItems(v, path ? `${path}.${k}` : k, out);
  }
  return out;
}
const moved = (content: Content) => movedPaths(content).length > 0 || movedItems(content).length > 0;
/** The same content with those elements and cards back in the layout. */
function unmove(content: Content): Content {
  let next = content;
  for (const p of movedItems(content)) {
    const item = { ...(getAt(next, p) as Record<string, unknown>) };
    delete item[ITEM_BOX_KEY];
    next = setAt(next, p, item as never);
  }
  for (const p of movedPaths(content)) {
    const el = { ...(getAt(next, p) as Record<string, unknown>) };
    delete el.box;
    next = setAt(next, p, el as never);
  }
  return next;
}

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
      {slide.block === 'references' && <RefRows slide={slide} variant={cur.variant} onSlide={onSlide} />}
    </>
  );
}

/** Slides whose items are drawn as cards (each card can also get its own look from the edit bar). */
const CARD_BLOCKS = new Set<Slide['block']>(['brief', 'tone', 'whatWeBuild', 'features', 'awards', 'techStack']);

/** The look of every card on the slide. */
function CardRows({ slide, onSlide }: { slide: Slide; onSlide: (patch: Partial<Slide>) => void }) {
  const cs: CardStyle = slide.cards ?? {};
  const set = (patch: Partial<CardStyle>) => {
    const next: CardStyle = { ...cs, ...patch };
    (Object.keys(next) as (keyof CardStyle)[]).forEach((k) => next[k] === undefined && delete next[k]);
    onSlide({ cards: Object.keys(next).length ? next : undefined });
  };
  const bgMode = !cs.bg ? 'auto' : cs.bg === 'none' ? 'none' : cs.bg === 'accent' ? 'accent' : 'custom';
  return (
    <>
      <Row label="Background">
        <Seg<string>
          value={bgMode}
          options={[
            { value: 'auto', label: 'Auto' },
            { value: 'none', label: 'Clear' },
            { value: 'accent', label: 'Accent' },
            { value: 'custom', label: 'Color' },
          ]}
          onChange={(v) =>
            set({ bg: v === 'auto' ? undefined : v === 'custom' ? (cs.bg?.startsWith('#') ? cs.bg : '#1d1d22') : v })
          }
        />
        {bgMode === 'custom' && (
          <div className="color-row" style={{ marginTop: 8 }}>
            <input type="color" value={cs.bg} onChange={(e) => set({ bg: e.target.value })} aria-label="Card color" />
          </div>
        )}
      </Row>
      <Row label="Border">
        <Seg<string>
          value={cs.border ?? 'line'}
          options={[
            { value: 'line', label: 'Line' },
            { value: 'none', label: 'None' },
            { value: 'accent', label: 'Accent' },
          ]}
          onChange={(v) => set({ border: v === 'line' ? undefined : (v as CardStyle['border']) })}
        />
      </Row>
      <Slider
        label="Corners"
        value={cs.radius ?? 0.3}
        min={0}
        max={3}
        step={0.1}
        def={0.3}
        unit="times"
        onChange={(v) => set({ radius: Math.abs(v - 0.3) < 0.01 ? undefined : v })}
      />
      <Slider
        label="Inner space"
        value={cs.pad ?? 1}
        min={0.5}
        max={1.8}
        step={0.05}
        def={1}
        unit="times"
        onChange={(v) => set({ pad: Math.abs(v - 1) < 0.01 ? undefined : v })}
      />
      <div className="switches">
        <Switch label="Shadow" checked={!!cs.shadow} onChange={(shadow) => set({ shadow: shadow || undefined })} />
        <Switch
          label="Accent edge"
          hint="A colored line along the left of each card."
          checked={!!cs.edge}
          onChange={(on) => set({ edge: on ? 'accent' : undefined })}
        />
      </div>
      {slide.cards && (
        <button type="button" className="tool-btn wide" onClick={() => onSlide({ cards: undefined })}>
          Back to the template look
        </button>
      )}
    </>
  );
}

/** References slide: picture frame, columns and what each reference shows. */
function RefRows({
  slide,
  variant,
  onSlide,
}: {
  slide: Slide;
  variant: string;
  onSlide: (patch: Partial<Slide>) => void;
}) {
  const d = refDisplay(slide);
  const set = (patch: Partial<RefDisplay>) =>
    onSlide({
      layout: { ...slide.layout, variant: slide.layout?.variant ?? variant, refs: { ...slide.layout?.refs, ...patch } },
    });
  return (
    <>
      {variant !== 'mood' && (
        <Row label="Frame" hint="Around the section pictures. Auto keeps each picture's own.">
          <Seg<RefDisplay['frame']>
            value={d.frame}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'browser', label: 'Browser' },
              { value: 'laptop', label: 'Laptop' },
              { value: 'none', label: 'Plain' },
            ]}
            onChange={(frame) => set({ frame })}
          />
        </Row>
      )}
      {variant === 'grid' && (
        <Row label="Columns">
          <Seg<string>
            value={String(d.columns)}
            options={[
              { value: '0', label: 'Auto' },
              { value: '2', label: '2' },
              { value: '3', label: '3' },
              { value: '4', label: '4' },
            ]}
            onChange={(v) => set({ columns: Number(v) as RefDisplay['columns'] })}
          />
        </Row>
      )}
      <div className="switches">
        <Switch label="Site name and type" checked={d.site} onChange={(site) => set({ site })} />
        <Switch
          label="Why we like it"
          hint="The notes from the library, editable on the slide."
          checked={d.why}
          onChange={(why) => set({ why })}
        />
        <Switch
          label="See it on the page"
          hint="Shows the whole page with the section highlighted. While presenting, clicking a picture opens it too."
          checked={d.viewer}
          onChange={(viewer) => set({ viewer })}
        />
        <Switch
          label="Live site link"
          hint="Opens the site, scrolled to the section where the browser supports it."
          checked={d.live}
          onChange={(live) => set({ live })}
        />
      </div>
    </>
  );
}

function ClientLogo({ deck, onDeck }: { deck: Deck; onDeck: (next: Deck) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Preview only: the logo as uploaded, or on a dark / light slide to check it reads on both.
  const [backdrop, setBackdrop] = useState<'clear' | 'dark' | 'light'>('clear');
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
          <div className={cls('logo-stage', `on-${backdrop}`)}>
            <div className="logo-stage-tone" role="radiogroup" aria-label="Preview on">
              {(['clear', 'dark', 'light'] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  role="radio"
                  aria-checked={backdrop === b}
                  className={cls(`bk-${b}`, backdrop === b && 'on')}
                  onClick={() => setBackdrop(b)}
                  title={b === 'clear' ? 'As uploaded (transparent)' : `On a ${b} slide`}
                />
              ))}
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={deck.client.logo} alt={`${deck.client.name} logo`} className="logo-preview" />
          </div>
        ) : (
          <button type="button" className="logo-stage is-empty" onClick={() => ref.current?.click()} disabled={busy}>
            {busy ? <Loader2 size={18} className="spin" /> : <ImageUp size={18} />}
            <span>{busy ? 'Uploading…' : 'Upload logo'}</span>
            <small>PNG, SVG or WebP, transparent works best</small>
          </button>
        )}
        {deck.client.logo && (
          <div className="logo-acts">
            <button type="button" className="tool-btn" onClick={() => ref.current?.click()} disabled={busy}>
              {busy ? <Loader2 size={14} className="spin" /> : <ImageUp size={14} />} Replace
            </button>
            <button type="button" className="tool-btn" onClick={() => setLogo(undefined)} aria-label="Remove client logo">
              <Trash2 size={14} /> Remove
            </button>
          </div>
        )}
        <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
      </div>
      {error && <small className="editbar-error">{error}</small>}
    </>
  );
}

/** Apply a brand kit (library) to the deck: brand color, fonts, client logo, color swatches. */
function BrandKitRow({ deck, onDeck }: { deck: Deck; onDeck: (d: Deck) => void }) {
  const kits = useBrandKits();
  const current = deck.theme.brandKit;
  return (
    <Row
      label="Brand kit"
      hint={
        current
          ? `Using ${current.name}: its colors show in the color pickers.`
          : 'Colors, fonts and logo from a brand kit in one click.'
      }
    >
      <div className="kit-pick">
        <select
          className="field"
          value={current?.id ?? ''}
          onChange={(e) => {
            const kit = kits?.find((k) => k.id === e.target.value);
            if (kit) onDeck(applyKit(deck, kit));
            else if (!e.target.value) onDeck({ ...deck, theme: { ...deck.theme, brandKit: undefined } });
          }}
        >
          <option value="">{kits === null ? 'Loading…' : kits.length ? 'No brand kit' : 'No brand kits yet'}</option>
          {kits?.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
        {current && (
          <span className="kit-pick-dots">
            {current.colors.slice(0, 5).map((c) => (
              <span key={c} style={{ background: c }} />
            ))}
          </span>
        )}
        <a className="tool-btn" href="/brand-kits" target="_blank" rel="noreferrer" title="Make or edit brand kits">
          Manage
        </a>
      </div>
    </Row>
  );
}
