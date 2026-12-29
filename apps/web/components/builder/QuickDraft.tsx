'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, CircleAlert, Loader2 } from 'lucide-react';
import type { BuilderInput, BuildJob, ServiceLine } from '@pm-deck/shared';
import { OptionInput } from '@/components/OptionInput';
import { api } from '@/lib/api';
import { TemplatePicker } from '../templates/TemplatePreview';
import { JobSteps } from './parts';
import { RELATIONSHIPS, type State } from './Wizard';

/** A client's name from their page title and address: the part of the title that is the address, else the address itself. */
export function nameFromSite(title: string, website: string): string {
  const host = website.replace(/^[a-z]+:\/\//i, '').replace(/^www\./i, '').split(/[/?#:]/)[0].toLowerCase();
  const labels = host.split('.');
  // example.co.uk, example.com.bd: the name is before the short parts.
  let i = labels.length - 2;
  while (i > 0 && labels[i].length <= 3) i--;
  const word = labels[Math.max(0, i)] ?? '';
  const flat = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const part = title
    .split(/\s[-–—|·:]\s|[|:]\s/)
    .map((t) => t.trim())
    .filter((t) => t && t.length <= 40 && flat(t) && word && (flat(word).includes(flat(t)) || flat(t).includes(flat(word))))
    .sort((a, b) => a.length - b.length)[0];
  return part ?? word.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

const NEEDS: { value: ServiceLine; label: string }[] = [
  { value: 'tech', label: 'Website, shop or app' },
  { value: 'design', label: 'Brand and design' },
];

/**
 * New deck from a website (Home → "Make a first draft"): reads the site, takes the brand, looks into the company; the
 * PM answers two questions meanwhile, then Claude writes the slides. Everything stays the wizard's own state, so
 * "Step by step" goes on from here with the brief and the research to edit.
 */
export function QuickDraft({
  s,
  set,
  setInput,
  setClient,
  toggleService,
  research,
  generate,
  generating,
  error,
  onError,
  onResearch,
  onGenerate,
  templateId,
}: {
  s: State;
  set: (patch: Partial<State>) => void;
  setInput: (patch: Partial<BuilderInput>) => void;
  setClient: (patch: Partial<BuilderInput['client']>) => void;
  toggleService: (svc: ServiceLine) => void;
  research: { job: BuildJob | null; error: string | null };
  generate: { job: BuildJob | null; error: string | null };
  generating: boolean;
  error: string | null;
  onError: (text: string | null) => void;
  onResearch: () => Promise<void>;
  onGenerate: () => Promise<void>;
  templateId: string;
}) {
  const { client, brandColor, services, relationship } = s.input;
  const website = client.website ?? '';
  const [reading, setReading] = useState<'going' | 'done' | 'failed'>(s.researchJob || s.research ? 'done' : 'going');
  const [about, setAbout] = useState('');
  /** Read the page, then look into the company; once (also when React mounts twice in development). */
  const [ready, setReady] = useState(false);
  const started = useRef(false);
  const typed = useRef(false);
  useEffect(() => {
    if (started.current || s.researchJob || s.research) return;
    started.current = true;
    api
      .inspectSite(website)
      .then((info) => {
        if (!typed.current) setClient({ name: nameFromSite(info.title, website) });
        if (info.brandColor) setInput({ brandColor: info.brandColor });
        setAbout(info.description || info.title);
        setReading('done');
      })
      .catch(() => setReading('failed'))
      .finally(() => setReady(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (ready) void onResearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const researchFailed = research.job?.status === 'failed' || !!research.error || (!!error && !s.researchJob);
  const looking = !s.research && !researchFailed;
  /** Pressed before the reading was done: writes as soon as it is. */
  const [queued, setQueued] = useState(false);
  useEffect(() => {
    if (!queued) return;
    if (researchFailed) setQueued(false);
    else if (s.research) {
      setQueued(false);
      void onGenerate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queued, s.research, researchFailed]);

  const writeFailed = generate.job?.status === 'failed' || !!generate.error;
  const writing = generating && !writeFailed;
  const now = research.job?.steps.find((x) => x.status === 'running')?.label;
  const steps: { title: string; note: string; state: 'waiting' | 'going' | 'done' | 'failed'; swatch?: string }[] = [
    {
      title: 'Read the website',
      note: reading === 'going' ? website : reading === 'failed' ? 'The site didn’t open. The research goes on without it.' : about || website,
      state: reading,
    },
    {
      title: 'Take their brand color',
      note: reading === 'going' ? '' : brandColor ? brandColor : 'No clear color found. Pick one in the editor.',
      state: reading === 'going' ? 'waiting' : 'done',
      swatch: brandColor,
    },
    {
      title: 'Look into the company',
      note: s.research ? s.research.summary : researchFailed ? (research.job?.error ?? research.error ?? error ?? '') : now ? `${now}…` : 'One to two minutes',
      state: s.research ? 'done' : researchFailed ? 'failed' : reading === 'going' ? 'waiting' : 'going',
    },
    {
      title: 'Write the slides',
      note: writing ? 'A few minutes. The deck opens by itself.' : queued ? 'Starts as soon as the reading is done.' : 'Prices are left for you to fill in.',
      state: writing ? 'going' : 'waiting',
    },
  ];
  const canWrite = !!client.name.trim() && !writing && !queued;

  return (
    <div className="quick">
      <header className="page-head">
        <div>
          <h1>{writing ? 'Writing your first draft' : s.research ? 'Ready to write' : 'Making your first draft'}</h1>
          <p>{website}</p>
        </div>
        <div className="page-head-acts">
          <button type="button" className="tool-btn" disabled={writing || queued} onClick={() => set({ quick: false, step: 2 })}>
            Add the brief
          </button>
          <button
            type="button"
            className="save-btn"
            disabled={!canWrite}
            onClick={() => {
              onError(null);
              if (looking) setQueued(true);
              else void onGenerate();
            }}
          >
            {(writing || queued) && <Loader2 size={17} className="spin" />}
            {writing ? 'Writing…' : queued ? 'Will write next' : 'Write the slides'}
          </button>
        </div>
      </header>

      {error && s.researchJob && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}

      <div className="quick-cols">
        <div className="quick-side">
          <ol className="quick-steps" aria-live="polite">
            {steps.map((x) => (
              <li key={x.title} className={`is-${x.state}`}>
                <span className="quick-icon" aria-hidden>
                  {x.state === 'going' ? <Loader2 size={17} className="spin" /> : x.state === 'done' ? <Check size={17} /> : x.state === 'failed' ? <CircleAlert size={17} /> : null}
                </span>
                <span>
                  <b>{x.title}</b>
                  {x.note && (
                    <small>
                      {x.swatch && x.state === 'done' && <i style={{ background: x.swatch }} />}
                      {x.note}
                    </small>
                  )}
                </span>
              </li>
            ))}
          </ol>
          {researchFailed && !writing && (
            <button
              type="button"
              className="tool-btn"
              onClick={() => {
                onError(null);
                void onResearch();
              }}
            >
              Look again
            </button>
          )}
          <fieldset disabled={writing}>
            <label>
              Client name
              <input
                className="field"
                value={client.name}
                onChange={(e) => {
                  typed.current = true;
                  setClient({ name: e.target.value });
                }}
              />
            </label>
            <label>
              Industry
              <OptionInput kind="industry" value={client.industry} onChange={(industry) => setClient({ industry })} placeholder="Helps pick similar work" />
            </label>
          </fieldset>
          <section>
            <h2>What do they need?</h2>
            <div className="tabs" role="group" aria-label="What they need">
              {NEEDS.map((n) => (
                <button key={n.value} type="button" className="tab" aria-pressed={services.includes(n.value)} disabled={writing} onClick={() => toggleService(n.value)}>
                  {n.label}
                </button>
              ))}
            </div>
          </section>
          <section>
            <h2>Do they know us?</h2>
            <div className="tabs" role="group" aria-label="Whether they know us">
              {RELATIONSHIPS.map((r) => (
                <button key={r.id} type="button" className="tab" aria-pressed={relationship === r.id} disabled={writing} onClick={() => setInput({ relationship: r.id })}>
                  {r.name}
                </button>
              ))}
            </div>
            <p className="views-note">{RELATIONSHIPS.find((r) => r.id === relationship)?.desc}.</p>
          </section>
        </div>
        <div className="quick-main">
          {generate.job ? (
            <>
              <h2>{writeFailed ? 'The draft stopped' : 'The slides'}</h2>
              {writeFailed && (
                <p className="notice" role="alert">
                  {generate.job.error ?? generate.error} Press “Write the slides” to try again.
                </p>
              )}
              <JobSteps job={generate.job} />
            </>
          ) : (
            <>
              <h2>Choose a look</h2>
              <TemplatePicker value={templateId} onChange={(id) => setInput({ templateId: id })} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
