'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Check, Copy, KeyRound, Loader2, Unplug } from 'lucide-react';
import type { AgentConnection } from '@pm-deck/shared';
import { SideNav } from '@/components/app/SideNav';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { deleteLater, useKept } from '@/lib/deleteLater';

const WAYS = [
  { id: 'claude', label: 'Claude' },
  { id: 'code', label: 'Claude Code' },
  { id: 'other', label: 'Another agent' },
] as const;
type Way = (typeof WAYS)[number]['id'];

const ASKS = [
  'Make a pitch deck for our new client in COpresentation. Research them first, then use this brief: …',
  'Design a 12-slide deck for this client yourself and put it in COpresentation.',
  'Which client read our deck the longest this month, and what should I do next?',
  'Translate our last deck into Bangla. Keep the names in English.',
  'Turn this prototype into an interactive slide in the deck, right after the features.',
];

const when = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** Text to take along: one press copies it. */
function CopyLine({ text, label, big }: { text: string; label: string; big?: boolean }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1800);
    } catch {
      /* no clipboard: the text is there to select */
    }
  };
  return (
    <div className={big ? 'agent-copy is-big' : 'agent-copy'}>
      <code>{text}</code>
      <button type="button" className={big ? 'primary-btn' : 'tool-btn'} onClick={copy} aria-label={`Copy ${label}`}>
        {done ? <Check size={15} /> : <Copy size={15} />} {done ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="agent-steps">
      {items.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ol>
  );
}

function Connections({ list, onDone }: { list: AgentConnection[]; onDone: () => void }) {
  return (
    <ul className="agent-list">
      {list.map((c) => (
        <li key={c.id}>
          <span>
            <b>{c.name}</b>
            <small>
              {c.person && `${c.person} · `}
              {c.kind === 'key' ? 'Key made' : 'Connected'} {when(c.createdAt)} · {c.lastUsedAt ? `last used ${when(c.lastUsedAt)}` : 'not used yet'}
            </small>
          </span>
          <button
            type="button"
            className="tool-btn"
            aria-label={`Disconnect ${c.name}`}
            onClick={() => deleteLater({ kind: 'agent', id: c.id, path: `/agents/${c.id}`, text: `${c.name} disconnected`, onDone })}
          >
            <Unplug size={15} /> Disconnect
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Connect Claude or any other agent (MCP): the address, how to, keys, and what is connected. */
export default function AgentsPage() {
  const { can } = useAuth();
  const admin = can('admin');
  const [url, setUrl] = useState('');
  const [mine, setMine] = useState<AgentConnection[] | null>(null);
  const [others, setOthers] = useState<AgentConnection[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [way, setWay] = useState<Way>('claude');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.agents().then(
      (r) => {
        setUrl(r.url);
        setMine(r.mine);
        setError(null);
      },
      (e: Error) => setError(e.message),
    );
    if (admin) api.otherAgents().then(setOthers, () => setOthers([]));
  }, [admin]);
  // Somebody connects in another tab, then comes back here.
  useEffect(() => {
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  const shown = useKept('agent', mine ?? []);
  const shownOthers = useKept('agent', others);
  const local = /^http:\/\/localhost/.test(url);

  const makeKey = async () => {
    setBusy(true);
    setKeyError(null);
    try {
      const made = await api.createAgentKey(name);
      setKey(made.key);
      setName('');
      load();
    } catch (e) {
      setKeyError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const command = `claude mcp add --transport http --scope user copresentation ${url}`;
  const config = JSON.stringify({ mcpServers: { copresentation: { type: 'http', url, headers: { Authorization: `Bearer ${key ?? '<your key>'}` } } } }, null, 2);

  return (
    <div className="app">
      <SideNav />
      <main className="page agents">
        <header className="page-head">
          <div>
            <h1>Connect Claude</h1>
            <p>Work with COpresentation from Claude or any agent that speaks MCP. What it makes shows up here, with your name.</p>
          </div>
        </header>

        {error && <p className="notice">{error}</p>}

        <section className="agent-address" aria-label="Address">
          <span>The address to give your agent</span>
          {url ? <CopyLine big text={url} label="the address" /> : <div className="agent-wait" />}
          {local && <p className="fine">This is your local copy: Claude Code on this computer can reach it, Claude on the web can’t.</p>}
        </section>

        <div className="agent-cols">
          <section aria-label="How to connect">
            <div className="tabs" role="group" aria-label="Which agent">
              {WAYS.map((w) => (
                <button key={w.id} type="button" className="tab" aria-pressed={way === w.id} onClick={() => setWay(w.id)}>
                  {w.label}
                </button>
              ))}
            </div>

            {way === 'claude' && (
              <Steps
                items={[
                  <>
                    In Claude, open <b>Settings → Connectors</b> and choose <b>Add custom connector</b>. On a team plan an owner of your Claude
                    organization adds it once for everyone.
                  </>,
                  <>Name it COpresentation and paste the address above. Leave the advanced fields empty.</>,
                  <>
                    Press <b>Connect</b>, sign in here with your work account and choose <b>Allow</b>.
                  </>,
                  <>Start a chat and ask for a deck.</>,
                ]}
              />
            )}
            {way === 'code' && (
              <Steps
                items={[
                  <>
                    Run this once in a terminal:
                    <CopyLine text={command} label="the command" />
                  </>,
                  <>
                    Start Claude Code, type <code>/mcp</code>, pick copresentation and choose <b>Authenticate</b>. Your browser opens; choose <b>Allow</b>.
                  </>,
                  <>Ask for a deck. It can also send decks from your computer: HTML, PDF or a zip.</>,
                ]}
              />
            )}
            {way === 'other' && (
              <>
                <Steps
                  items={[
                    <>If your agent can sign in to MCP servers by itself (OAuth), the address above is all it needs.</>,
                    <>
                      If not, make a key for it. The key works as you: keep it out of chats and shared files.
                      <form
                        className="agent-key"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (name.trim() && !busy) void makeKey();
                        }}
                      >
                        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="What is it for? e.g. Cursor on my laptop" aria-label="What the key is for" />
                        <button type="submit" className="tool-btn" disabled={!name.trim() || busy}>
                          {busy ? <Loader2 size={15} className="spin" /> : <KeyRound size={15} />} Make a key
                        </button>
                      </form>
                      {keyError && (
                        <p className="notice" role="alert">
                          {keyError}
                        </p>
                      )}
                      {key && (
                        <div className="agent-new" role="status">
                          <p>Copy it now. It is shown only this once.</p>
                          <CopyLine text={key} label="the key" />
                        </div>
                      )}
                    </>,
                    <>
                      Put both in the agent’s MCP settings. Most read this:
                      <CopyLine text={config} label="the settings" />
                    </>,
                  ]}
                />
              </>
            )}
          </section>

          <section className="agent-asks" aria-label="What to ask">
            <h2>Then ask it</h2>
            <ul>
              {ASKS.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </section>
        </div>

        <section className="agent-connected" aria-label="Connected">
          <h2>Connected as you</h2>
          {mine === null && !error && <div className="agent-wait" />}
          {mine && !shown.length && <p className="fine">Nothing yet. An agent appears here as soon as you allow it.</p>}
          <Connections list={shown} onDone={load} />
          {shownOthers.length > 0 && (
            <>
              <h2>Connected by the team</h2>
              <Connections list={shownOthers} onDone={load} />
            </>
          )}
        </section>
      </main>
    </div>
  );
}
