'use client';

import Link from 'next/link';
import { Switch } from '@/components/controls';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CircleAlert, ImageUp, LayoutTemplate, Loader2, Search, Sparkles, Trash2, Wand2 } from 'lucide-react';
import type { BuilderInput, ClientResearch, Relationship, ResearchDepth, ServiceLine } from '@pm-deck/shared';
import { api, type ReferenceFacets } from '@/lib/api';
import { useUndo } from '@/lib/undo';
import { merged, STARTER } from '@/components/library/parts';
import { JobSteps, ResearchEditor } from './parts';
import { useJob } from './useJob';
import { RichText } from '../app/RichText';
import { TemplatePicker } from '../templates/TemplatePreview';
import { BriefFiles } from './BriefFiles';
import { startTemplate, useTemplates } from '@/lib/templates';

const STEPS = ['Client', 'Research', 'Brief', 'Generate'] as const;

/** Quick starts for "Claude designs it". */
const DESIGN_IDEAS = [
  'Calm and premium: light pages, serif headings',
  'Bold and young: big type, dark pages',
  'Clean corporate: crisp, lots of white space',
  'Warm and friendly: soft colors, rounded cards',
];

const DEPTHS: { id: ResearchDepth; name: string; time: string; desc: string }[] = [
  { id: 'quick', name: 'Quick', time: '~30 s', desc: 'Reads the client’s website (home and about pages).' },
  { id: 'focused', name: 'Focused', time: '~1–2 min', desc: 'Also searches the web for the company and its competitors.' },
  { id: 'deep', name: 'Deep', time: '~3–5 min', desc: 'More searches, competitors’ websites and the wider industry.' },
];

const RELATIONSHIPS: { id: Relationship; name: string; desc: string }[] = [
  { id: 'new', name: 'New client', desc: 'Full COdesign intro, clientele and awards' },
  { id: 'existing', name: 'Existing client', desc: 'Short intro' },
  { id: 'retainer', name: 'Retainer', desc: 'Straight to the work' },
];

interface State {
  step: number;
  input: BuilderInput;
  depth: ResearchDepth;
  /** What the PM wants the research to look into (optional). */
  researchContext: string;
  research: ClientResearch | null;
  researchJob: string | null;
  generateJob: string | null;
}

const EMPTY: State = {
  step: 0,
  input: {
    client: { name: '', industry: '', website: '' },
    relationship: 'new',
    services: ['tech'],
    brandColor: '',
    brief: '',
    notes: '',
  },
  depth: 'focused',
  researchContext: '',
  research: null,
  researchJob: null,
  generateJob: null,
};

const KEY = 'pmdeck.builder';

export function Wizard() {
  const router = useRouter();
  const [s, setS] = useState<State>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [facets, setFacets] = useState<ReferenceFacets | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const set = (patch: Partial<State>) => setS((x) => ({ ...x, ...patch }));
  const setInput = (patch: Partial<BuilderInput>) => setS((x) => ({ ...x, input: { ...x.input, ...patch } }));
  const undo = useUndo();
  const setClient = (patch: Partial<BuilderInput['client']>) =>
    setS((x) => ({ ...x, input: { ...x.input, client: { ...x.input.client, ...patch } } }));

  // Keep progress in this tab, so a refresh doesn't lose the research.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(KEY);
      let next: State = saved ? { ...EMPTY, ...(JSON.parse(saved) as State) } : EMPTY;
      // Templates → "New deck": that template's design.
      const tpl = new URLSearchParams(window.location.search).get('template');
      if (tpl) next = { ...next, input: { ...next.input, templateId: tpl } };
      setS(next);
    } catch {
      /* ignore */
    }
    setLoaded(true);
    api.referenceFacets().then(setFacets).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (loaded) sessionStorage.setItem(KEY, JSON.stringify(s));
  }, [s, loaded]);
  useEffect(() => {
    if (loaded) headingRef.current?.focus();
  }, [s.step, loaded]);

  const research = useJob(s.researchJob);
  const generate = useJob(s.generateJob);
  const { templates } = useTemplates();

  useEffect(() => {
    if (research.job?.status === 'done' && research.job.research && !s.research) set({ research: research.job.research });
  }, [research.job, s.research]);
  useEffect(() => {
    if (generate.job?.status === 'done' && generate.job.deckId) {
      sessionStorage.removeItem(KEY);
      router.push(`/decks/${generate.job.deckId}`);
    }
  }, [generate.job, router]);

  // ---------- brand colour from the website ----------
  const [detecting, setDetecting] = useState(false);
  const [detected, setDetected] = useState<string | null>(null);
  const [siteLogo, setSiteLogo] = useState<string | null>(null);
  const logoRef = useRef<HTMLInputElement>(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const uploadLogo = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      setLogoBusy(true);
      try {
        const { url } = await api.uploadImage(String(reader.result));
        setClient({ logo: url });
        setSiteLogo(null);
      } catch (err) {
        setError(`Logo upload failed: ${(err as Error).message}`);
      } finally {
        setLogoBusy(false);
      }
    };
    reader.readAsDataURL(file);
  };
  const detect = async () => {
    const website = s.input.client.website?.trim();
    if (!website || detecting) return;
    setDetecting(true);
    setDetected(null);
    try {
      const info = await api.inspectSite(website);
      if (info.brandColor) setInput({ brandColor: info.brandColor });
      setSiteLogo(info.logoUrl && info.logoUrl !== s.input.client.logo ? info.logoUrl : null);
      setDetected(info.brandColor ? `Found ${info.brandColor} on ${info.title || website}` : 'No clear brand colour on the site');
    } catch (err) {
      setDetected((err as Error).message);
    } finally {
      setDetecting(false);
    }
  };

  const toggleService = (svc: ServiceLine) => {
    const has = s.input.services.includes(svc);
    const next = has ? s.input.services.filter((x) => x !== svc) : [...s.input.services, svc];
    if (next.length) setInput({ services: next });
  };

  const runResearch = async () => {
    setError(null);
    set({ research: null, researchJob: null });
    try {
      const job = await api.startResearch(s.input.client, s.depth, s.researchContext.trim() || undefined);
      set({ researchJob: job.id });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const runGenerate = async () => {
    setError(null);
    try {
      const job = await api.startGenerate(
        // Always a template: the house one may have been refined since the sample deck was written.
        // "Claude designs it": the house template's slides, then Claude's look over them.
        {
          ...s.input,
          brandColor: s.input.brandColor || undefined,
          templateId: s.input.design === 'ai' ? 'codesign-template' : startTemplate(templates, s.input.templateId),
          designHint: s.input.design === 'ai' ? s.input.designHint?.trim() || undefined : undefined,
        },
        s.research,
      );
      set({ generateJob: job.id });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const next = (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    set({ step: Math.min(s.step + 1, STEPS.length - 1) });
  };
  const back = () => set({ step: Math.max(s.step - 1, 0) });
  const startOver = () => {
    sessionStorage.removeItem(KEY);
    setS(EMPTY);
    setDetected(null);
  };

  if (!loaded) return <div className="loading">Loading…</div>;

  const researching = research.job?.status === 'running';
  const templateId = startTemplate(templates, s.input.templateId);
  const templateName = templates?.find((t) => t.id === templateId)?.title ?? 'COdesign';
  const generating = generate.job?.status === 'running' || (s.generateJob && !generate.job && !generate.error);
  const industries = merged(facets?.industries, STARTER.industries);

  return (
    <div className="wizard">
      <ol className="wizard-steps" aria-label="Steps">
        {STEPS.map((label, i) => (
          <li key={label} className={i === s.step ? 'on' : i < s.step ? 'done' : undefined} aria-current={i === s.step ? 'step' : undefined}>
            <span>{i + 1}</span> {label}
          </li>
        ))}
      </ol>

      {error && (
        <p className="form-error" role="alert">
          <CircleAlert size={14} /> {error}
        </p>
      )}

      {s.step === 0 && (
        <form className="wizard-card" onSubmit={next}>
          <h2 ref={headingRef} tabIndex={-1}>
            Who is the deck for?
          </h2>
          <div className="wizard-grid">
            <label>
              Client name
              <input className="field" required value={s.input.client.name} onChange={(e) => setClient({ name: e.target.value })} placeholder="e.g. Doreen Group" autoFocus />
            </label>
            <label>
              Industry
              <input className="field" list="builder-industries" value={s.input.client.industry} onChange={(e) => setClient({ industry: e.target.value })} placeholder="e.g. Real estate" />
              <datalist id="builder-industries">
                {industries.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </label>
            <label className="wide">
              Website <em>optional, but research is much better with it</em>
              <input
                className="field"
                inputMode="url"
                value={s.input.client.website ?? ''}
                onChange={(e) => setClient({ website: e.target.value })}
                onBlur={() => !s.input.brandColor && detect()}
                placeholder="example.com"
              />
            </label>
            <div className="wide">
              <span className="field-label">Relationship</span>
              <div className="choice-row" role="radiogroup" aria-label="Relationship">
                {RELATIONSHIPS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    role="radio"
                    aria-checked={s.input.relationship === r.id}
                    className={s.input.relationship === r.id ? 'choice on' : 'choice'}
                    onClick={() => setInput({ relationship: r.id })}
                  >
                    <strong>{r.name}</strong>
                    <span>{r.desc}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="field-label">Services in this pitch</span>
              <div className="switches">
                {(['tech', 'design'] as ServiceLine[]).map((svc) => (
                  <Switch
                    key={svc}
                    label={svc === 'tech' ? 'Tech' : 'Creative'}
                    hint={svc === 'tech' ? 'Web, apps, e-commerce' : 'Brand, art direction'}
                    checked={s.input.services.includes(svc)}
                    onChange={() => toggleService(svc)}
                  />
                ))}
              </div>
            </div>
            <div>
              <span className="field-label">Brand colour</span>
              <div className="color-pick">
                <input
                  type="color"
                  value={s.input.brandColor || '#2f6bff'}
                  onChange={(e) => setInput({ brandColor: e.target.value })}
                  aria-label="Brand colour"
                />
                <input
                  className="field"
                  value={s.input.brandColor ?? ''}
                  onChange={(e) => setInput({ brandColor: e.target.value })}
                  placeholder="#2f6bff"
                  aria-label="Brand colour hex"
                />
                <button type="button" className="tool-btn" onClick={detect} disabled={!s.input.client.website || detecting}>
                  {detecting ? <Loader2 size={14} className="spin" /> : <Wand2 size={14} />} From website
                </button>
              </div>
              {detected && <p className="fine-note">{detected}</p>}
            </div>
            <div>
              <span className="field-label">
                Client logo <em>optional · shown on the cover and the dashboard</em>
              </span>
              <div className="logo-pick">
                {s.input.client.logo ? (
                  <div className="logo-stage">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.input.client.logo} alt={`${s.input.client.name || 'Client'} logo`} className="logo-preview" />
                  </div>
                ) : (
                  <button type="button" className="logo-stage is-empty" onClick={() => logoRef.current?.click()} disabled={logoBusy}>
                    {logoBusy ? <Loader2 size={18} className="spin" /> : <ImageUp size={18} />}
                    <span>{logoBusy ? 'Uploading…' : 'Upload logo'}</span>
                    <small>PNG, SVG or WebP, transparent works best</small>
                  </button>
                )}
                {s.input.client.logo && (
                  <div className="logo-acts">
                    <button type="button" className="tool-btn" onClick={() => logoRef.current?.click()} disabled={logoBusy}>
                      {logoBusy ? <Loader2 size={14} className="spin" /> : <ImageUp size={14} />} Replace
                    </button>
                    <button type="button" className="tool-btn" onClick={() => {
                        const { logo } = s.input.client;
                        setClient({ logo: undefined });
                        undo.offer('Removed the client logo', () => setClient({ logo }));
                      }} aria-label="Remove logo">
                      <Trash2 size={14} /> Remove
                    </button>
                  </div>
                )}
                <input ref={logoRef} type="file" accept="image/*" hidden onChange={(e) => uploadLogo(e.target.files?.[0])} />
              </div>
              {siteLogo && (
                <p className="fine-note logo-suggest">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={siteLogo} alt="" /> Found an image that may be the logo on their site.
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      setClient({ logo: siteLogo });
                      setSiteLogo(null);
                    }}
                  >
                    Use it
                  </button>
                </p>
              )}
            </div>
          </div>
          <footer className="wizard-foot">
            <Link href="/" className="tool-btn">
              Cancel
            </Link>
            <button type="submit" className="save-btn" disabled={!s.input.client.name.trim()}>
              Next <ArrowRight size={15} />
            </button>
          </footer>
        </form>
      )}

      {s.step === 1 && (
        <section className="wizard-card">
          <h2 ref={headingRef} tabIndex={-1}>
            Research {s.input.client.name}
          </h2>
          <div className="choice-row three" role="radiogroup" aria-label="Research depth">
            {DEPTHS.map((d) => (
              <button
                key={d.id}
                type="button"
                role="radio"
                aria-checked={s.depth === d.id}
                className={s.depth === d.id ? 'choice on' : 'choice'}
                onClick={() => set({ depth: d.id })}
                disabled={researching}
              >
                <strong>
                  {d.name} <em>{d.time}</em>
                </strong>
                <span>{d.desc}</span>
              </button>
            ))}
          </div>
          <label className="research-context">
            <span className="field-label">
              What should Claude look into? <em>optional · used while researching, and kept with the research</em>
            </span>
            <textarea
              className="field"
              rows={3}
              value={s.researchContext}
              onChange={(e) => set({ researchContext: e.target.value })}
              disabled={researching}
              maxLength={2000}
              placeholder={`e.g. “They plan an online store next year: look at local e-commerce rivals.” · “Focus on ${
                s.input.client.name || 'their'
              }’s real-estate business, not the rest.” · “We met their marketing head; they find the current site slow.”`}
            />
          </label>
          {!s.input.client.website && <p className="fine-note">No website given: research uses web search only.</p>}
          <div className="wizard-actions">
            <button type="button" className="save-btn" onClick={runResearch} disabled={researching || (!s.input.client.website && s.depth === 'quick')}>
              {researching ? <Loader2 size={15} className="spin" /> : <Search size={15} />}{' '}
              {s.research ? 'Research again' : 'Run research'}
            </button>
          </div>

          {research.job && research.job.status !== 'done' && <JobSteps job={research.job} />}
          {research.job?.status === 'failed' && <p className="form-error">{research.job.error}</p>}
          {research.error && <p className="form-error">{research.error}</p>}

          {s.research && (
            <>
              <h3 className="wizard-sub">Research summary · edit anything before the deck is written</h3>
              <ResearchEditor research={s.research} onChange={(research) => set({ research })} />
            </>
          )}

          <footer className="wizard-foot">
            <button type="button" className="tool-btn" onClick={back}>
              <ArrowLeft size={15} /> Back
            </button>
            <button type="button" className="save-btn" onClick={() => next()} disabled={researching}>
              {s.research ? 'Next' : 'Skip research'} <ArrowRight size={15} />
            </button>
          </footer>
        </section>
      )}

      {s.step === 2 && (
        <form className="wizard-card" onSubmit={next}>
          <h2 ref={headingRef} tabIndex={-1}>
            The brief
          </h2>
          <div className="wizard-grid">
            <div className="wide">
              Files from the client <em>the forms they filled in and sent back, RFPs, requirement sheets (optional)</em>
              <BriefFiles
                files={s.input.files ?? []}
                onChange={(fn) => setS((x) => ({ ...x, input: { ...x.input, files: fn(x.input.files ?? []) } }))}
              />
            </div>
            <div className="wide">
              From the client <em>paste their email, RFP or requirements (optional)</em>
              <RichText
                label="Brief from the client"
                minRows={9}
                value={s.input.brief}
                onChange={(brief) => setInput({ brief })}
                placeholder="We want a new corporate website that…"
              />
            </div>
            <div className="wide">
              Your notes <em>deadline, budget range, things to stress or avoid</em>
              <RichText
                label="Your notes"
                minRows={4}
                value={s.input.notes}
                onChange={(notes) => setInput({ notes })}
                placeholder="Launch before Eid. They liked our work for Bata."
              />
            </div>
          </div>
          <footer className="wizard-foot">
            <button type="button" className="tool-btn" onClick={back}>
              <ArrowLeft size={15} /> Back
            </button>
            <button type="submit" className="save-btn">
              Next <ArrowRight size={15} />
            </button>
          </footer>
        </form>
      )}

      {s.step === 3 && (
        <section className="wizard-card">
          <h2 ref={headingRef} tabIndex={-1}>
            Generate the deck
          </h2>
          <dl className="wizard-summary">
            <div>
              <dt>Client</dt>
              <dd>
                {s.input.client.name}
                {s.input.client.industry && ` · ${s.input.client.industry}`}
              </dd>
            </div>
            <div>
              <dt>Pitch</dt>
              <dd>
                {RELATIONSHIPS.find((r) => r.id === s.input.relationship)?.name} ·{' '}
                {s.input.services.map((x) => (x === 'tech' ? 'Tech' : 'Creative')).join(' + ')}
              </dd>
            </div>
            <div>
              <dt>Research</dt>
              <dd>{s.research ? `${DEPTHS.find((d) => d.id === s.research!.depth)?.name} · ${s.research.sources.length} sources` : 'None'}</dd>
            </div>
            <div>
              <dt>Brief</dt>
              <dd>{s.input.brief ? `${s.input.brief.slice(0, 90)}${s.input.brief.length > 90 ? '…' : ''}` : 'None'}</dd>
            </div>
            <div>
              <dt>Files</dt>
              <dd>
                {s.input.files?.length
                  ? s.input.files.map((f) => f.name).join(', ')
                  : 'None'}
              </dd>
            </div>
          </dl>
          <h3 className="wizard-sub">Design</h3>
          <div className="choice-row two design-choice" role="radiogroup" aria-label="Design">
            <button
              type="button"
              role="radio"
              aria-checked={s.input.design !== 'ai'}
              className={s.input.design !== 'ai' ? 'choice on' : 'choice'}
              onClick={() => setInput({ design: 'template' })}
              disabled={Boolean(generating)}
            >
              <strong>
                <LayoutTemplate size={15} /> From a template
              </strong>
              <span>
                Every slide type takes the template’s design.{' '}
                {s.input.design !== 'ai' && <b className="choice-pick">Using: {templateName}</b>}
              </span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={s.input.design === 'ai'}
              className={s.input.design === 'ai' ? 'choice on' : 'choice'}
              onClick={() => setInput({ design: 'ai' })}
              disabled={Boolean(generating)}
            >
              <strong>
                <Sparkles size={15} /> No template: Claude designs it
              </strong>
              <span>A look of its own for this client: fonts, page colors, cards, rhythm, transitions. Their brand color stays.</span>
            </button>
          </div>
          {s.input.design === 'ai' ? (
            <label className="design-hint">
              <span className="field-label">
                Any wishes for the look? <em>optional · otherwise Claude picks what suits the client</em>
              </span>
              <textarea
                className="field"
                rows={2}
                maxLength={1000}
                value={s.input.designHint ?? ''}
                onChange={(e) => setInput({ designHint: e.target.value })}
                disabled={Boolean(generating)}
                placeholder="e.g. “Calm and premium, light pages, serif headings.” · “Bold and young: big type, dark pages.”"
              />
              <span className="design-ideas">
                {DESIGN_IDEAS.map((idea) => (
                  <button key={idea} type="button" className="chip-btn" onClick={() => setInput({ designHint: idea })} disabled={Boolean(generating)}>
                    {idea}
                  </button>
                ))}
              </span>
            </label>
          ) : (
            <TemplatePicker value={templateId} onChange={(id) => setInput({ templateId: id })} />
          )}
          <p className="fine-note">
            <Sparkles size={13} /> Claude writes the client-specific slides. COdesign’s own slides stay as they are, references come
            from the library, and budget amounts are left for you to fill in.
          </p>

          {generate.job && <JobSteps job={generate.job} />}
          {generate.job?.status === 'failed' && <p className="form-error">{generate.job.error}</p>}
          {generate.error && <p className="form-error">{generate.error}</p>}

          <footer className="wizard-foot">
            <button type="button" className="tool-btn" onClick={back} disabled={Boolean(generating)}>
              <ArrowLeft size={15} /> Back
            </button>
            <button type="button" className="save-btn" onClick={runGenerate} disabled={Boolean(generating)}>
              {generating ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}{' '}
              {generating ? 'Writing the deck…' : 'Generate deck'}
            </button>
          </footer>
        </section>
      )}

      {s.step > 0 && !generating && (
        <button type="button" className="link-btn start-over" onClick={startOver}>
          Start over
        </button>
      )}
    </div>
  );
}
