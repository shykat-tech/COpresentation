'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, CircleAlert, Loader2, Lock, UserRound } from 'lucide-react';
import { ROLES, type Role, type UserProfile } from '@pm-deck/shared';
import { api, type AiSettings } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirmDialog } from '@/lib/dialog';

export default function SettingsPage() {
  const [ai, setAi] = useState<AiSettings | null>(null);
  const [storage, setStorage] = useState<{ supabase: boolean } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    api
      .aiSettings()
      .then(setAi)
      .catch(() => setError(true));
    api
      .storageSettings()
      .then(setStorage)
      .catch(() => setStorage(null));
  }, []);

  return (
    <div className="app">
      <main className="page narrow">
        <Link href="/" className="back">
          <ArrowLeft size={16} /> Decks
        </Link>
        <h1>Settings</h1>

        <UsersCard />

        <section className="setting-card">
          <div className="setting-head">
            <div>
              <h2>AI provider</h2>
              <p>Used for client research, deck generation and “Ask AI” edits.</p>
            </div>
            <span className="lock">
              <Lock size={14} /> Locked
            </span>
          </div>

          {error && (
            <p className="notice">
              Can’t reach the API, so the connection status is unknown. Start it with <code>npm run dev:api</code>.
            </p>
          )}

          <div className="setting-grid">
            <label>
              Provider
              <select disabled value="anthropic">
                <option value="anthropic">{ai?.providerName ?? 'Claude API'}</option>
              </select>
            </label>
            <label>
              Model
              <select disabled value={ai?.model ?? ''}>
                <option value={ai?.model ?? ''}>{ai?.model ?? '—'}</option>
              </select>
            </label>
            <div className="conn">
              Status
              {ai?.connected ? (
                <span className="ok">
                  <CheckCircle2 size={16} /> Connected
                </span>
              ) : (
                <span className="warn">
                  <CircleAlert size={16} /> {ai ? 'Not connected: add ANTHROPIC_API_KEY to apps/api/.env' : 'Unknown'}
                </span>
              )}
            </div>
          </div>
          <p className="fine">{ai?.lockedReason ?? 'Only Admins can change the AI provider or model.'}</p>
        </section>

        <section className="setting-card">
          <div className="setting-head">
            <div>
              <h2>Storage</h2>
              <p>Where decks, the reference library and uploaded images are kept.</p>
            </div>
          </div>
          <div className="setting-grid">
            <div className="conn">
              Status
              {storage?.supabase ? (
                <span className="ok">
                  <CheckCircle2 size={16} /> Supabase connected
                </span>
              ) : (
                <span className="warn">
                  <CircleAlert size={16} />{' '}
                  {storage
                    ? 'Not connected: decks are saved as files and the reference library is off. Add the Supabase keys to apps/api/.env.'
                    : 'Unknown'}
                </span>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

/** People who have signed in, and their roles. Admins change roles here; others see their own. */
function UsersCard() {
  const { me, can, refresh } = useAuth();
  const admin = can('admin');
  const [users, setUsers] = useState<UserProfile[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (admin)
      api
        .users()
        .then(setUsers)
        .catch((e) => setError((e as Error).message));
  }, [admin]);

  const change = async (u: UserProfile, role: Role) => {
    if (
      u.id === me.id &&
      role !== 'admin' &&
      !(await confirmDialog({ title: 'Give up your own Admin role?', message: 'You won’t be able to change anyone’s role any more, including your own.', confirmLabel: 'Give it up' }))
    )
      return;
    setBusy(u.id);
    setError(null);
    try {
      const saved = await api.setRole(u.id, role);
      setUsers((list) => list?.map((x) => (x.id === saved.id ? saved : x)) ?? null);
      if (u.id === me.id) await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const myRole = ROLES.find((r) => r.value === me.role);
  return (
    <section className="setting-card">
      <div className="setting-head">
        <div>
          <h2>People</h2>
          <p>
            {admin
              ? 'Everyone who has signed in with a co.design Google account. New people start as PM.'
              : `You are signed in as ${me.email}, with the ${myRole?.label ?? me.role} role. ${myRole?.desc ?? ''}.`}
          </p>
        </div>
      </div>
      {error && <p className="notice">{error}</p>}
      {admin && (
        <ul className="people">
          {users === null && !error && (
            <li className="people-empty">
              <Loader2 size={15} className="spin" /> Loading…
            </li>
          )}
          {users?.map((u) => (
            <li key={u.id}>
              {u.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={u.avatarUrl} alt="" className="whoami-avatar" referrerPolicy="no-referrer" />
              ) : (
                <span className="whoami-avatar">
                  <UserRound size={15} />
                </span>
              )}
              <span className="whoami-text">
                <b>
                  {u.name || u.email}
                  {u.id === me.id && <em> (you)</em>}
                </b>
                <small>
                  {u.email}
                  {u.lastSeenAt && ` · last seen ${new Date(u.lastSeenAt).toLocaleDateString()}`}
                </small>
              </span>
              {busy === u.id && <Loader2 size={15} className="spin" />}
              <select
                className="field people-role"
                value={u.role}
                disabled={busy !== null}
                onChange={(e) => change(u, e.target.value as Role)}
                aria-label={`Role for ${u.name || u.email}`}
                title={ROLES.find((r) => r.value === u.role)?.desc}
              >
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      )}
      {admin && (
        <p className="fine">
          Admin: everything, plus people and settings · PM: builds and edits decks, references and works · Viewer:
          opens, presents and downloads decks.
        </p>
      )}
    </section>
  );
}
