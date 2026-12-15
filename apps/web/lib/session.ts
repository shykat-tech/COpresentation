'use client';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * The browser's Supabase client, used only for sign-in (Google) and the session token.
 * All data goes through the API, which checks the token on every request.
 * Created on first use: without the env values (or in the client player) there is no sign-in.
 */
let client: SupabaseClient | null | undefined;

export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  client =
    url && key && typeof window !== 'undefined'
      ? createClient(url, key, {
          auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
        })
      : null;
  return client;
}

/** The current access token (refreshed when it is about to expire), or null when signed out. */
export async function accessToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session?.access_token ?? null;
}

/** Fired when the API says the session is no longer valid, so the app can ask to sign in again. */
export const SESSION_ENDED = 'pmdeck:session-ended';
