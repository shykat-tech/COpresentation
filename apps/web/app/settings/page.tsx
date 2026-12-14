'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, CircleAlert, Lock } from 'lucide-react';
import { api, type AiSettings } from '@/lib/api';

export default function SettingsPage() {
  const [ai, setAi] = useState<AiSettings | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    api.aiSettings().then(setAi).catch(() => setError(true));
  }, []);

  return (
    <div className="app">
      <main className="page narrow">
        <Link href="/" className="back">
          <ArrowLeft size={16} /> Decks
        </Link>
        <h1>Settings</h1>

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
          <p className="fine">{ai?.lockedReason ?? 'Only admins will be able to change the AI provider or model.'}</p>
        </section>
      </main>
    </div>
  );
}
