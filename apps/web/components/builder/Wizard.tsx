'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check, CircleAlert, ImageUp, Loader2, Search, Sparkles, Wand2, X } from 'lucide-react';
import type { BuilderInput, ClientResearch, Relationship, ResearchDepth, ServiceLine } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { useUndo } from '@/lib/undo';
import { OptionInput } from '@/components/OptionInput';
import { JobSteps, ResearchEditor } from './parts';
import { useJob } from './useJob';
import { RichText } from '../app/RichText';
import { TemplatePicker } from '../templates/TemplatePreview';
import { BriefFiles } from './BriefFiles';
import { ClientCover } from './ClientCover';
import { QuickDraft, nameFromSite } from './QuickDraft';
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

/** How the sentence on the first step says it. */
const AS_SAID: Record<Relationship, string> = { new: 'a new client', existing: 'an existing client', retainer: 'on a retainer' };

export const RELATIONSHIPS: { id: Relationship; name: string; desc: string }[] = [
  { id: 'new', name: 'New client', desc: 'Full COdesign intro, clientele and awards' },
  { id: 'existing', name: 'Existing client', desc: 'Short intro' },
  { id: 'retainer', name: 'Retainer', desc: 'Straight to the work' },
];

export interface State {
  /** One screen from the client's website (QuickDraft) instead of the steps. */
  quick?: boolean;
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
      const params = new URLSearchParams(window.location.search);
      const tpl = params.get('template');
      if (tpl) next = { ...next, input: { ...next.input, templateId: tpl } };
      // Home → a client's website ("Make a first draft"), or "Add the brief" (then the steps, brief included).
      const site = params.get('site')?.trim().slice(0, 500);
      const brief = params.has('brief');
      if (site) {
        const before = next;
        next = { ...EMPTY, quick: !brief, input: { ...EMPTY.input, client: { name: nameFromSite('', site), industry: '', website: site } } };
        if (before.input.client.name && before.input.client.website !== site)
          undo.offer(`Started a new draft. The one for ${before.input.client.name} was put aside`, () => setS(before));
      } else if (brief && next.quick) next = { ...next, quick: false };
      if (params.size) {
        // Used once: a refresh goes on from here instead of starting over.
        sessionStorage.setItem(KEY, JSON.stringify(next));
        window.history.replaceState(null, '', window.location.pathname);
      }
      setS(next);
    } catch {
      /* ignore */
    }
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        setError(`The logo wasn’t added. ${(err as Error).message}`);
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
    if (!s.input.client.name.trim()) return setError('Type the client’s name first.');
    setError(null);
    set({ step: Math.min(s.step + 1, STEPS.length - 1) });
  };
  const back = () => set({ step: Math.max(s.step - 1, 0) });
  const startOver = () => {
    sessionStorage.removeItem(KEY);
    setS(EMPTY);
    setDetected(null);
  };

  if (!loaded) return <div className="activity-skeleton" />;

  const researching = research.job?.status === 'running';
  const templateId = startTemplate(templates, s.input.templateId);
  const generating = generate.job?.status === 'running' || (s.generateJob && !generate.job && !generate.error);

  if (s.quick)
    return (
      <QuickDraft
        s={s}
        set={set}
        setInput={setInput}
        setClient={setClient}
        toggleService={toggleService}
        research={research}
        generate={generate}
        generating={Boolean(generating)}
        error={error}
        onError={setError}
        onResearch={runResearch}
        onGenerate={runGenerate}
        templateId={templateId}
      />
    );

  const { client } = s.input;
  const clientName = client.name.trim() || 'the client';
  const busy = Boolean(generating) || researching;

  /** The floating bar every step ends in: the way back, where you are, the way on. */
  const dock = (left: ReactNode, right: ReactNode) => (
    <footer className="nd-dock">
      <div>{left}</div>
      <ol aria-label="Steps">
        {STEPS.map((label, i) => (
          <li key={label} aria-current={i === s.step ? 'step' : undefined}>
            <button type="button" disabled={i >= s.step || busy} onClick={() => set({ step: i })}>
              {i < s.step && <Check size={13} />}
              {label}
            </button>
          </li>
        ))}
      </ol>
      <div>{right}</div>
    </footer>
  );
  const backBtn = (
    <button type="button" className="tool-btn" onClick={back} disabled={busy}>
      Back
    </button>
  );
  const head = (title: string, lead?: string) => (
    <header className="nd-head">
      <h1 ref={headingRef} tabIndex={-1}>
        {title}
      </h1>
      {lead && <p>{lead}</p>}
      {error && (
        <p className="form-error" role="alert">
          <CircleAlert size={14} /> {error}
        </p>
      )}
    </header>
  );

  return (
    <div className="nd" data-step={s.step}>
      {s.step === 0 && (
        <form className="nd-step" onSubmit={next}>
          <div className="nd-cols">
            <div>
              {head('Who are you pitching to?')}
              {/* One sentence instead of a form: every gap is a field. */}
              <div className="nd-say">
                <p>
                  We’re pitching{' '}
                  <span className="nd-pills" role="group" aria-label="Services in this pitch">
                    {(['tech', 'design'] as ServiceLine[]).map((svc) => (
                      <button
                        key={svc}
                        type="button"
                        aria-pressed={s.input.services.includes(svc)}
                        title={svc === 'tech' ? 'Web, apps, e-commerce' : 'Brand, art direction'}
                        onClick={() => toggleService(svc)}
                      >
                        {svc === 'tech' ? 'Tech' : 'Creative'}
                      </button>
                    ))}
                  </span>{' '}
                  to{' '}
                  <input className="nd-in" required value={client.name} onChange={(e) => setClient({ name: e.target.value })} placeholder="client name" aria-label="Client name" autoComplete="off" spellCheck={false} />
                </p>
                <p>
                  They work in{' '}
                  <OptionInput kind="industry" className="nd-in" value={client.industry} onChange={(v) => setClient({ industry: v })} placeholder="industry" aria-label="Industry" />
                </p>
                <p>
                  Their website is{' '}
                  <input
                    className="nd-in"
                    inputMode="url"
                    value={client.website ?? ''}
                    onChange={(e) => setClient({ website: e.target.value })}
                    onBlur={() => !s.input.brandColor && detect()}
                    placeholder="example.com"
                    aria-label="Website (optional)"
                    autoComplete="off"
                    spellCheck={false}
                  />
                </p>
                <p>
                  They are{' '}
                  <span className="nd-pills" role="radiogroup" aria-label="Relationship">
                    {RELATIONSHIPS.map((r) => (
                      <button key={r.id} type="button" role="radio" aria-checked={s.input.relationship === r.id} onClick={() => setInput({ relationship: r.id })}>
                        {AS_SAID[r.id]}
                      </button>
                    ))}
                  </span>
                </p>
              </div>
              <p className="nd-note">
                {RELATIONSHIPS.find((r) => r.id === s.input.relationship)?.desc} at the start of the deck.
                {!client.website && ' Research works much better with their website.'}
              </p>
            </div>

            <aside className="nd-cover" aria-label="Their cover">
              <ClientCover template={templates?.find((t) => t.id === templateId)} input={s.input} />
              <div className="nd-brand">
                <label className="nd-color">
                  <input type="color" value={/^#[0-9a-f]{6}$/i.test(s.input.brandColor ?? '') ? s.input.brandColor : '#2f6bff'} onChange={(e) => setInput({ brandColor: e.target.value })} aria-label="Pick their brand color" />
                  <input value={s.input.brandColor ?? ''} onChange={(e) => setInput({ brandColor: e.target.value })} placeholder="Brand color" aria-label="Brand color code" spellCheck={false} />
                </label>
                {client.website && (
                  <button type="button" className="tool-btn" onClick={detect} disabled={detecting}>
                    {detecting ? <Loader2 size={15} className="spin" /> : <Wand2 size={15} />} From their website
                  </button>
                )}
                <button type="button" className="tool-btn" onClick={() => logoRef.current?.click()} disabled={logoBusy}>
                  {logoBusy ? <Loader2 size={15} className="spin" /> : <ImageUp size={15} />} {logoBusy ? 'Uploading…' : client.logo ? 'Replace logo' : 'Add logo'}
                </button>
                {client.logo && (
                  <button
                    type="button"
                    className="tool-btn"
                    onClick={() => {
                      const { logo } = client;
                      setClient({ logo: undefined });
                      undo.offer('Removed the client logo', () => setClient({ logo }));
                    }}
                  >
                    <X size={15} /> Remove logo
                  </button>
                )}
                <input ref={logoRef} type="file" accept="image/*" hidden onChange={(e) => uploadLogo(e.target.files?.[0])} />
              </div>
              {detected && <p className="nd-note">{detected}</p>}
              {siteLogo && (
                <p className="nd-note logo-suggest">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={siteLogo} alt="" /> This may be their logo.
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
            </aside>
          </div>
          {dock(
            <Link href="/decks" className="tool-btn">
              Cancel
            </Link>,
            <button type="submit" className="save-btn">
              Next <ArrowRight size={15} />
            </button>,
          )}
        </form>
      )}

      {s.step === 1 && (
        <section className="nd-step">
          {head(s.research ? `What we found about ${clientName}` : `What should Claude find out about ${clientName}?`, s.research ? 'Change anything here before the deck is written.' : undefined)}
          {s.research ? (
            <ResearchEditor research={s.research} onChange={(r) => set({ research: r })} />
          ) : research.job && research.job.status !== 'done' ? (
            <div className="nd-job">
              <JobSteps job={research.job} />
            </div>
          ) : (
            <>
              <textarea
                className="nd-ask"
                rows={2}
                value={s.researchContext}
                onChange={(e) => set({ researchContext: e.target.value })}
                maxLength={2000}
                aria-label="What Claude should look into (optional)"
                placeholder="They plan an online store next year. Look at local rivals."
              />
              <div className="nd-depths" role="radiogroup" aria-label="How deep to look">
                {DEPTHS.map((d) => (
                  <button key={d.id} type="button" role="radio" aria-checked={s.depth === d.id} disabled={!client.website && d.id === 'quick'} onClick={() => set({ depth: d.id })}>
                    <b>{d.time.replace('~', '')}</b>
                    <strong>{d.name}</strong>
                    <span>{d.desc}</span>
                  </button>
                ))}
              </div>
              {!client.website && <p className="nd-note">There’s no website to read, so Claude searches the web only.</p>}
            </>
          )}
          {(research.job?.status === 'failed' || research.error) && (
            <p className="form-error" role="alert">
              {research.job?.error ?? research.error}
            </p>
          )}
          {dock(
            backBtn,
            s.research ? (
              <>
                <button type="button" className="tool-btn" onClick={() => set({ research: null, researchJob: null })}>
                  Research again
                </button>
                <button type="button" className="save-btn" onClick={() => next()}>
                  Next <ArrowRight size={15} />
                </button>
              </>
            ) : (
              <>
                <button type="button" className="tool-btn" onClick={() => next()} disabled={researching}>
                  Skip
                </button>
                <button type="button" className="save-btn" onClick={runResearch} disabled={researching || (!client.website && s.depth === 'quick')}>
                  {researching ? <Loader2 size={15} className="spin" /> : <Search size={15} />} {researching ? 'Looking…' : 'Research'}
                </button>
              </>
            ),
          )}
        </section>
      )}

      {s.step === 2 && (
        <form className="nd-step" onSubmit={next}>
          {head(`What did ${clientName} ask for?`, 'Paste their words or drop their files. You can also leave this empty.')}
          <div className="nd-brief">
            <div className="nd-paper">
              <RichText label="Brief from the client" minRows={14} value={s.input.brief} onChange={(brief) => setInput({ brief })} placeholder="We want a new corporate website that…" />
            </div>
            <div className="nd-brief-side">
              <BriefFiles files={s.input.files ?? []} onChange={(fn) => setS((x) => ({ ...x, input: { ...x.input, files: fn(x.input.files ?? []) } }))} />
              <div>
                <h2>Your notes</h2>
                <RichText label="Your notes" minRows={4} value={s.input.notes} onChange={(notes) => setInput({ notes })} placeholder="Launch before Eid. They liked our work for Bata." />
              </div>
            </div>
          </div>
          {dock(
            backBtn,
            <button type="submit" className="save-btn">
              Next <ArrowRight size={15} />
            </button>,
          )}
        </form>
      )}

      {s.step === 3 && (
        <section className="nd-step">
          {head(generating ? `Writing the deck for ${clientName}` : 'How should it look?', generating ? 'A few minutes. The deck opens by itself.' : undefined)}
          <div className="nd-last">
            <div>
              {generate.job && generate.job.status !== 'done' ? (
                <div className="nd-job">
                  <JobSteps job={generate.job} />
                </div>
              ) : null}
              {(generate.job?.status === 'failed' || generate.error) && (
                <p className="form-error" role="alert">
                  {generate.job?.error ?? generate.error}
                </p>
              )}
              {!generating && (
                <>
                  <div className="tabs" role="radiogroup" aria-label="Design">
                    <button type="button" role="radio" className="tab" aria-checked={s.input.design !== 'ai'} aria-pressed={s.input.design !== 'ai'} onClick={() => setInput({ design: 'template' })}>
                      From a template
                    </button>
                    <button type="button" role="radio" className="tab" aria-checked={s.input.design === 'ai'} aria-pressed={s.input.design === 'ai'} onClick={() => setInput({ design: 'ai' })}>
                      <Sparkles size={15} /> Claude designs it
                    </button>
                  </div>
                  {s.input.design === 'ai' ? (
                    <div className="nd-wish">
                      <textarea
                        className="nd-ask"
                        rows={2}
                        maxLength={1000}
                        value={s.input.designHint ?? ''}
                        onChange={(e) => setInput({ designHint: e.target.value })}
                        aria-label="Wishes for the look (optional)"
                        placeholder="Calm and premium, light pages, serif headings."
                      />
                      <span className="design-ideas">
                        {DESIGN_IDEAS.map((idea) => (
                          <button key={idea} type="button" className="chip-btn" onClick={() => setInput({ designHint: idea })}>
                            {idea}
                          </button>
                        ))}
                      </span>
                      <p className="nd-note">Fonts, page colors, cards and rhythm made for this client. Leave it empty and Claude picks what suits them.</p>
                    </div>
                  ) : (
                    <TemplatePicker value={templateId} onChange={(id) => setInput({ templateId: id })} />
                  )}
                </>
              )}
            </div>
            <aside className="nd-recap">
              <h2>What goes in</h2>
              <dl>
                {[
                  { at: 0, label: 'Client', text: [client.name, client.industry].filter(Boolean).join(', ') },
                  {
                    at: 0,
                    label: 'Pitch',
                    text: `${s.input.services.map((x) => (x === 'tech' ? 'Tech' : 'Creative')).join(' and ')}, ${AS_SAID[s.input.relationship]}`,
                  },
                  { at: 1, label: 'Research', text: s.research ? `${DEPTHS.find((d) => d.id === s.research!.depth)?.name}, ${s.research.sources.length} sources` : 'None' },
                  { at: 2, label: 'Brief', text: s.input.brief ? `${s.input.brief.slice(0, 120)}${s.input.brief.length > 120 ? '…' : ''}` : 'None' },
                  { at: 2, label: 'Files', text: s.input.files?.length ? s.input.files.map((f) => f.name).join(', ') : 'None' },
                ].map((r) => (
                  <div key={r.label}>
                    <dt>{r.label}</dt>
                    <dd>{r.text}</dd>
                    <button type="button" className="link-btn" onClick={() => set({ step: r.at })} disabled={busy} aria-label={`Change: ${r.label}`}>
                      Change
                    </button>
                  </div>
                ))}
              </dl>
              <p className="nd-note">COdesign’s own slides stay as they are. References come from the library. Prices are left for you to fill in.</p>
              {!generating && (
                <button type="button" className="link-btn" onClick={startOver}>
                  Start over
                </button>
              )}
            </aside>
          </div>
          {dock(
            backBtn,
            <button type="button" className="save-btn" onClick={runGenerate} disabled={Boolean(generating)}>
              {generating ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} {generating ? 'Writing…' : 'Write the deck'}
            </button>,
          )}
        </section>
      )}
    </div>
  );
}
