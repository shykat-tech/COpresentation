'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { ActivityItem } from '@pm-deck/shared';
import { api } from '@/lib/api';
import { SideNav } from '@/components/app/SideNav';
import { ActivityLine } from '@/components/app/ActivityLine';

const PAGE = 50;

const dayLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export default function ActivityPage() {
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (before?: string) => {
    setLoading(true);
    setError(null);
    try {
      const page = await api.activity(PAGE, before);
      setItems((list) => (before ? [...(list ?? []), ...page] : page));
      setMore(page.length === PAGE);
    } catch (err) {
      setError((err as Error).message);
      setItems((list) => list ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Group consecutive entries by day.
  const groups: { day: string; items: ActivityItem[] }[] = [];
  for (const a of items ?? []) {
    const day = dayLabel(a.createdAt);
    if (groups.at(-1)?.day !== day) groups.push({ day, items: [] });
    groups.at(-1)!.items.push(a);
  }

  return (
    <div className="app">
      <SideNav />
      <main className="page">
        <header className="page-head">
          <div>
            <h1>Activity</h1>
            <p>Everything that happened to decks and the reference library, newest first.</p>
          </div>
        </header>

        {error && <p className="notice">{error}</p>}
        {items === null && <div className="activity-skeleton" />}
        {items?.length === 0 && !error && <p className="empty">Nothing has happened yet.</p>}

        {groups.map((g) => (
          <section key={g.day} className="activity-day" aria-label={g.day}>
            <h2>{g.day}</h2>
            <div className="activity">
              {g.items.map((a) => (
                <p key={a.id}>
                  <ActivityLine a={a} />
                  <time dateTime={a.createdAt}>{time(a.createdAt)}</time>
                </p>
              ))}
            </div>
          </section>
        ))}

        {items && items.length > 0 && more && (
          <button type="button" className="tool-btn load-more" onClick={() => load(items.at(-1)!.createdAt)} disabled={loading}>
            {loading && <Loader2 size={14} className="spin" />} Show older
          </button>
        )}
      </main>
    </div>
  );
}
