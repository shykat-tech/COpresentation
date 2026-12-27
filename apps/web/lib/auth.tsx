'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { roleAtLeast, type Role, type UserProfile } from '@pm-deck/shared';
import { CodesignMark } from '@/components/app/CodesignMark';
import { api } from './api';
import { getSupabase, SESSION_ENDED } from './session';

const DOMAIN = process.env.NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN || 'co.design';

interface AuthState {
  me: UserProfile;
  /** True when the signed-in person has at least this role. */
  can: (min: Role) => boolean;
  signOut: () => Promise<void>;
  /** Reload the profile (after a role change). */
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/** The signed-in person. Only used inside <AuthGate>, which renders nothing else until sign-in. */
export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside <AuthGate>');
  return ctx;
}

type Status =
  | { kind: 'loading' }
  | { kind: 'signed-out'; message?: string }
  | { kind: 'offline' }
  | { kind: 'ready'; me: UserProfile };

/**
 * Shows the app only to signed-in @co.design people (Google through Supabase Auth). The API
 * checks the domain and role on every request; this decides what to show.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  /** Share links (/p/<token>) are for clients: no sign-in. */
  const isPublic = usePathname()?.startsWith('/p/') ?? false;

  const load = useCallback(async () => {
    const sb = getSupabase();
    if (sb) {
      // Resolves after Supabase has read the OAuth return (?code=…), which can then be tidied away.
      const { data } = await sb.auth.getSession();
      const url = new URL(window.location.href);
      if (url.searchParams.has('code')) {
        url.searchParams.delete('code');
        window.history.replaceState(null, '', url.toString());
      }
      if (!data.session) return setStatus({ kind: 'signed-out' });
    }
    try {
      setStatus({ kind: 'ready', me: await api.me() });
    } catch (err) {
      const msg = (err as Error).message;
      const status = (err as Error & { status?: number }).status;
      if (status === 401 || status === 403) {
        await sb?.auth.signOut();
        setStatus({ kind: 'signed-out', message: status === 403 ? msg : undefined });
      } else {
        // Supabase says "signed in" again each time the tab is opened: if the server can't be reached just then,
        // what is on screen (an open deck) stays. Only the first load has nothing to show.
        setStatus((s) => (s.kind === 'ready' ? s : { kind: 'offline' }));
      }
    }
  }, []);

  useEffect(() => {
    if (isPublic) return;
    load();
    const sb = getSupabase();
    const sub = sb?.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') load();
    });
    const ended = () => load();
    window.addEventListener(SESSION_ENDED, ended);
    return () => {
      sub?.data.subscription.unsubscribe();
      window.removeEventListener(SESSION_ENDED, ended);
    };
  }, [load]);

  // No connection yet: keep trying, and at once when the browser is back online.
  const waiting = status.kind === 'offline';
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(load, 5000);
    window.addEventListener('online', load);
    return () => {
      clearInterval(t);
      window.removeEventListener('online', load);
    };
  }, [waiting, load]);

  const signOut = useCallback(async () => {
    await getSupabase()?.auth.signOut();
    setStatus({ kind: 'signed-out' });
  }, []);

  if (isPublic) return <>{children}</>;
  if (status.kind === 'loading')
    return (
      <div className="loading">
        <Loader2 size={18} className="spin" />
      </div>
    );
  if (status.kind === 'signed-out') return <SignIn message={status.message} />;
  if (status.kind === 'offline')
    return (
      <div className="login">
        <div className="login-card">
          <CodesignMark size={28} className="brand-mark" />
          <h1>Reconnecting…</h1>
          <p>
            COpresentation can’t be reached right now. It may be updating, or your connection dropped. This page
            opens by itself as soon as it’s back.
          </p>
          {process.env.NODE_ENV === 'development' && (
            <p className="fine">
              Working locally? Start the API with <code>npm run dev:api</code>.
            </p>
          )}
          <button type="button" className="login-btn" onClick={load}>
            Try again
          </button>
        </div>
      </div>
    );

  const me = status.me;
  const value: AuthState = {
    me,
    can: (min) => roleAtLeast(me.role, min),
    signOut,
    refresh: load,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function SignIn({ message }: { message?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sb = getSupabase();

  const google = async () => {
    if (!sb) return;
    setBusy(true);
    setError(null);
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.href,
        // Offer the work account first; the API is what actually enforces the domain.
        queryParams: { hd: DOMAIN, prompt: 'select_account' },
      },
    });
    if (error) {
      setBusy(false);
      setError(error.message);
    }
  };

  return (
    <div className="login">
      <div className="login-card">
        <CodesignMark size={28} className="brand-mark" />
        <h1>
          <b>CO</b>presentation
        </h1>
        <p>Sign in with your @{DOMAIN} Google account.</p>
        {(message || error) && (
          <p className="login-error" role="alert">
            {message ?? error}
          </p>
        )}
        <button type="button" className="login-btn" onClick={google} disabled={busy || !sb}>
          {busy ? <Loader2 size={16} className="spin" /> : <GoogleMark />}
          Continue with Google
        </button>
        {!sb && (
          <p className="fine">
            Sign-in isn’t set up: add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to apps/web/.env.local.
          </p>
        )}
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden>
      <path
        fill="#FFC107"
        d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"
      />
    </svg>
  );
}
