'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { normalizeDeck, type Deck, type ViewEvent } from '@pm-deck/shared';
import { API_URL } from '@/lib/api';
import { Player } from '@/components/deck/Player';

/**
 * A share link (/p/<token>): the deck as the client sees it, no sign-in. Time on each slide is reported
 * (only while the tab is visible) so the PM sees what held attention: Share → Stats in the editor.
 */
export default function SharePage() {
  const { token } = useParams<{ token: string }>();
  const [deck, setDeck] = useState<Deck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const session = useRef(`v${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`);
  const current = useRef<{ id: string; since: number } | null>(null);
  const pending = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    fetch(`${API_URL}/share/${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(body?.message || 'This link does not work');
        return body as { deck: Deck };
      })
      .then((b) => {
        setDeck(normalizeDeck(b.deck));
        document.title = b.deck.title;
      })
      .catch((e) => setError(e instanceof TypeError ? 'This presentation couldn’t be loaded. Check your connection and reload the page.' : (e as Error).message));
  }, [token]);

  /** Adds the time on the slide on screen to what's waiting to be sent. */
  const tally = useCallback(() => {
    const c = current.current;
    if (!c || document.visibilityState !== 'visible') return;
    const now = Date.now();
    pending.current.set(c.id, (pending.current.get(c.id) ?? 0) + (now - c.since));
    c.since = now;
  }, []);
  const flush = useCallback(
    (beacon = false) => {
      tally();
      const events: ViewEvent[] = [...pending.current.entries()]
        .filter(([, ms]) => ms >= 300)
        .map(([slideId, ms]) => ({ session: session.current, slideId, ms: Math.min(ms, 10 * 60_000) }));
      if (!events.length) return;
      pending.current.clear();
      const url = `${API_URL}/share/${encodeURIComponent(token)}/views`;
      const body = JSON.stringify({ events });
      if (beacon && navigator.sendBeacon) navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }));
      else fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
    },
    [tally, token],
  );

  useEffect(() => {
    if (!deck) return;
    const t = setInterval(() => flush(), 15_000);
    const onVis = () => {
      if (document.visibilityState === 'hidden') flush(true);
      else if (current.current) current.current.since = Date.now();
    };
    const onHide = () => flush(true);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onHide);
    };
  }, [deck, flush]);

  const onSlide = useCallback(
    (id: string) => {
      tally();
      current.current = { id, since: Date.now() };
    },
    [tally],
  );

  if (error)
    return (
      <div className="share-gone">
        <strong>{error}</strong>
        <span>Ask the person who sent it for a new link.</span>
      </div>
    );
  if (!deck) return <div className="share-gone">Loading…</div>;
  return <Player deck={deck} onSlide={onSlide} />;
}
