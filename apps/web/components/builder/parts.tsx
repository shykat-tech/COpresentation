'use client';

import { Check, CircleAlert, Loader2, MinusCircle, Plus, X } from 'lucide-react';
import type { BuildJob, ClientResearch } from '@pm-deck/shared';

export function JobSteps({ job }: { job: BuildJob }) {
  const total = job.steps.length;
  const finished = job.steps.filter(
    (s) => s.status === 'done' || s.status === 'failed' || s.status === 'skipped',
  ).length;
  const running = job.steps.some((s) => s.status === 'running');
  const pct = total ? Math.min(1, (finished + (running ? 0.5 : 0)) / total) : 0;
  return (
    <>
      <div
        className={`job-progress is-${job.status}`}
        role="progressbar"
        aria-label="Progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct * 100)}
      >
        <div className="job-progress-head">
          <span>{job.status === 'done' ? 'Done' : job.status === 'failed' ? 'Stopped' : 'Working…'}</span>
          <span>
            {finished} of {total} steps
          </span>
        </div>
        <div className="job-progress-bar">
          <span style={{ width: `${pct * 100}%` }} />
        </div>
      </div>
      <ol className="job-steps" aria-live="polite">
        {job.steps.map((s) => (
          <li key={s.key} className={`is-${s.status}`}>
            <span className="job-icon" aria-hidden>
              {s.status === 'running' && <Loader2 size={15} className="spin" />}
              {s.status === 'done' && <Check size={15} />}
              {s.status === 'failed' && <CircleAlert size={15} />}
              {s.status === 'skipped' && <MinusCircle size={15} />}
            </span>
            <span>
              {s.label}
              {s.detail && <small>{s.detail}</small>}
            </span>
            <span className="sr-only">{s.status}</span>
          </li>
        ))}
      </ol>
    </>
  );
}

type ListKey = 'businessLines' | 'audiences' | 'websiteIssues' | 'websiteStrengths' | 'opportunities' | 'keyFacts';

const GROUPS: { title: string; fields: { key: ListKey; label: string; add: string }[] }[] = [
  {
    title: 'The business',
    fields: [
      { key: 'businessLines', label: 'Business lines', add: 'Add a business line' },
      { key: 'audiences', label: 'Audiences', add: 'Add an audience' },
    ],
  },
  {
    title: 'Their current website',
    fields: [
      { key: 'websiteIssues', label: 'Issues', add: 'Add an issue' },
      { key: 'websiteStrengths', label: 'Strengths', add: 'Add a strength' },
    ],
  },
  {
    title: 'Where we can help',
    fields: [
      { key: 'opportunities', label: 'Opportunities', add: 'Add an opportunity' },
      { key: 'keyFacts', label: 'Key facts', add: 'Add a fact' },
    ],
  },
];

/** A list of short texts, one editable row each. */
function ListEditor({
  label,
  items,
  addLabel,
  onChange,
}: {
  label: string;
  items: string[];
  addLabel: string;
  onChange: (items: string[]) => void;
}) {
  return (
    <div className="rlist">
      <div className="rlist-head">
        <span>{label}</span>
        <small>{items.length}</small>
      </div>
      <ul>
        {items.map((item, i) => (
          <li key={i}>
            <textarea
              className="rlist-input"
              rows={1}
              value={item}
              autoFocus={!item && i === items.length - 1}
              aria-label={`${label} ${i + 1}`}
              onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))}
              onBlur={(e) => !e.target.value.trim() && onChange(items.filter((_, j) => j !== i))}
            />
            <button
              type="button"
              className="rlist-x"
              aria-label={`Remove ${label} ${i + 1}`}
              onClick={() => onChange(items.filter((_, j) => j !== i))}
            >
              <X size={13} />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="rlist-add" onClick={() => onChange([...items, ''])}>
        <Plus size={13} /> {addLabel}
      </button>
    </div>
  );
}

/** The research summary, editable before it is used to write the deck. */
export function ResearchEditor({
  research,
  onChange,
}: {
  research: ClientResearch;
  onChange: (r: ClientResearch) => void;
}) {
  const set = (patch: Partial<ClientResearch>) => onChange({ ...research, ...patch });
  const setComp = (i: number, patch: Partial<ClientResearch['competitors'][number]>) =>
    set({ competitors: research.competitors.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  return (
    <div className="research-doc">
      <section className="rsec">
        <h4>Summary</h4>
        <textarea
          className="field rsummary"
          rows={5}
          value={research.summary}
          onChange={(e) => set({ summary: e.target.value })}
          aria-label="Research summary"
        />
      </section>

      {GROUPS.map((g) => (
        <section key={g.title} className="rsec">
          <h4>{g.title}</h4>
          <div className="rsec-cols">
            {g.fields.map((f) => (
              <ListEditor
                key={f.key}
                label={f.label}
                addLabel={f.add}
                items={research[f.key]}
                onChange={(items) => set({ [f.key]: items } as Partial<ClientResearch>)}
              />
            ))}
          </div>
        </section>
      ))}

      <section className="rsec">
        <h4>
          Competitors <small>{research.competitors.length}</small>
        </h4>
        <div className="rcomp-list">
          {research.competitors.map((c, i) => (
            <div key={i} className="rcomp">
              <div className="rcomp-top">
                <input
                  className="field rcomp-name"
                  value={c.name}
                  placeholder="Company"
                  aria-label={`Competitor ${i + 1} name`}
                  onChange={(e) => setComp(i, { name: e.target.value })}
                />
                <input
                  className="field rcomp-web"
                  value={c.website ?? ''}
                  placeholder="website (optional)"
                  aria-label={`Competitor ${i + 1} website`}
                  onChange={(e) => setComp(i, { website: e.target.value || undefined })}
                />
                <button
                  type="button"
                  className="rlist-x"
                  aria-label={`Remove competitor ${c.name || i + 1}`}
                  onClick={() => set({ competitors: research.competitors.filter((_, j) => j !== i) })}
                >
                  <X size={13} />
                </button>
              </div>
              <textarea
                className="rlist-input rcomp-note"
                rows={1}
                value={c.note}
                placeholder="What matters about them"
                aria-label={`Competitor ${i + 1} note`}
                onChange={(e) => setComp(i, { note: e.target.value })}
              />
            </div>
          ))}
        </div>
        <button
          type="button"
          className="rlist-add"
          onClick={() => set({ competitors: [...research.competitors, { name: '', note: '' }] })}
        >
          <Plus size={13} /> Add a competitor
        </button>
      </section>

      {research.sources.length > 0 && (
        <details className="rsec sources">
          <summary>
            <h4>
              Sources <small>{research.sources.length}</small>
            </h4>
          </summary>
          <ul className="rsources">
            {research.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noreferrer">
                  <span>{s.title || s.url}</span>
                  <small>{hostOf(s.url)}</small>
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};
