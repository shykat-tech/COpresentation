'use client';

import { Check, CircleAlert, Loader2, MinusCircle } from 'lucide-react';
import type { BuildJob, ClientResearch } from '@pm-deck/shared';

export function JobSteps({ job }: { job: BuildJob }) {
  return (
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
  );
}

const LIST_FIELDS: { key: keyof ClientResearch; label: string; hint: string }[] = [
  { key: 'businessLines', label: 'Business lines', hint: 'One per line' },
  { key: 'audiences', label: 'Audiences', hint: 'One per line' },
  { key: 'websiteIssues', label: 'Current website: issues', hint: 'One per line' },
  { key: 'websiteStrengths', label: 'Current website: strengths', hint: 'One per line' },
  { key: 'opportunities', label: 'Opportunities', hint: 'One per line' },
  { key: 'keyFacts', label: 'Key facts', hint: 'One per line' },
];

const lines = (v: string) =>
  v
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

/** The research summary, editable before it is used to write the deck. */
export function ResearchEditor({
  research,
  onChange,
}: {
  research: ClientResearch;
  onChange: (r: ClientResearch) => void;
}) {
  const set = (patch: Partial<ClientResearch>) => onChange({ ...research, ...patch });
  return (
    <div className="research">
      <label className="wide">
        Summary
        <textarea className="field" rows={4} value={research.summary} onChange={(e) => set({ summary: e.target.value })} />
      </label>
      {LIST_FIELDS.map(({ key, label, hint }) => (
        <label key={key}>
          {label} <em>{hint}</em>
          <textarea
            className="field"
            rows={4}
            defaultValue={(research[key] as string[]).join('\n')}
            onBlur={(e) => set({ [key]: lines(e.target.value) } as Partial<ClientResearch>)}
          />
        </label>
      ))}
      <label className="wide">
        Competitors <em>One per line: name — note</em>
        <textarea
          className="field"
          rows={4}
          defaultValue={research.competitors.map((c) => `${c.name} — ${c.note}`).join('\n')}
          onBlur={(e) =>
            set({
              competitors: lines(e.target.value).map((l) => {
                const [name, ...rest] = l.split(/\s+[—–-]\s+/);
                const old = research.competitors.find((c) => c.name === name.trim());
                return { name: name.trim(), note: rest.join(' — ').trim(), website: old?.website };
              }),
            })
          }
        />
      </label>
      {research.sources.length > 0 && (
        <details className="wide sources">
          <summary>{research.sources.length} sources</summary>
          <ul>
            {research.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noreferrer">
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
