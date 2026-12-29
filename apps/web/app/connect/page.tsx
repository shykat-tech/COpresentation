'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { AgentRequest } from '@pm-deck/shared';
import { SignInScreen } from '@/components/app/SignInScreen';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** An agent asks to work as this person (OAuth): who it is, what it may do, yes or no. Behind the usual sign-in. */
export default function ConnectPage() {
  const { me, can, signOut } = useAuth();
  const request = useMemo(() => Object.fromEntries(new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search)), []);
  const [agent, setAgent] = useState<AgentRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<'ask' | 'busy' | 'yes' | 'no'>('ask');

  useEffect(() => {
    api.agentRequest(request).then(setAgent, (e: Error) => setError(e.message));
  }, [request]);

  const answer = async (allow: boolean) => {
    setState('busy');
    setError(null);
    try {
      const { redirect } = await api.answerAgent(request, allow);
      setState(allow ? 'yes' : 'no');
      window.location.assign(redirect);
    } catch (e) {
      setError((e as Error).message);
      setState('ask');
    }
  };

  if (error && !agent)
    return (
      <SignInScreen title="Can’t connect">
        <p role="alert">{error}</p>
        <a className="signin-btn" href="/agents">
          How to connect
        </a>
      </SignInScreen>
    );
  if (!agent)
    return (
      <div className="loading">
        <Loader2 size={18} className="spin" />
      </div>
    );
  if (state === 'yes' || state === 'no')
    return (
      <SignInScreen title={state === 'yes' ? 'Connected' : 'Cancelled'}>
        <p>
          {state === 'yes' ? `Go back to ${agent.name}: it can use COpresentation now.` : `${agent.name} didn’t get access.`} You can close this page.
        </p>
      </SignInScreen>
    );
  return (
    <SignInScreen title="Connect">
      <p className="connect-who">
        <strong>{agent.name}</strong> wants to use COpresentation as you, {me.name || me.email}.
      </p>
      <ul className="connect-can">
        <li>Read the team’s decks, the libraries and how clients read a deck</li>
        {can('pm') && <li>Make decks, change them and add references, with your name on it</li>}
        {can('pm') && <li>Make public links to a deck</li>}
        <li>It can’t delete anything or change settings</li>
      </ul>
      {error && (
        <p className="signin-error" role="alert">
          {error}
        </p>
      )}
      <div className="connect-actions">
        <button type="button" className="signin-btn" disabled={state === 'busy'} onClick={() => answer(true)}>
          {state === 'busy' && <Loader2 size={18} className="spin" />}
          Allow
        </button>
        <button type="button" className="connect-no" disabled={state === 'busy'} onClick={() => answer(false)}>
          Cancel
        </button>
      </div>
      <p className="fine">
        You’ll go back to <b>{agent.goesTo}</b>. Only allow this if you just started it yourself. You can disconnect it any time under Connect Claude.{' '}
        <button type="button" className="connect-other" onClick={signOut}>
          Not you?
        </button>
      </p>
    </SignInScreen>
  );
}
