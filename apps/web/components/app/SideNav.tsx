'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { BriefcaseBusiness, History, Library, Settings, Sparkles, UserRound } from 'lucide-react';
import { setMyName, useMyName } from '@/lib/me';
import { CodesignMark } from './CodesignMark';

const LINKS = [
  { href: '/', label: 'Decks', icon: Sparkles },
  { href: '/works', label: 'Works', icon: BriefcaseBusiness },
  { href: '/library', label: 'Reference library', icon: Library },
  { href: '/activity', label: 'Activity', icon: History },
  { href: '/settings', label: 'Settings', icon: Settings },
];

function WhoAmI() {
  const name = useMyName();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  if (name === null) return <div className="whoami" />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    setMyName(draft);
    setEditing(false);
  };

  if (!name || editing) {
    return (
      <form className="whoami is-editing" onSubmit={submit}>
        <label htmlFor="whoami-name">Your name</label>
        <p>Shown as “added by” and in the activity feed.</p>
        <input
          id="whoami-name"
          className="field"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="e.g. Fahim Morshed"
          autoComplete="name"
          maxLength={80}
          autoFocus={editing}
        />
        <div className="whoami-actions">
          <button type="submit" className="save-btn" disabled={!draft.trim()}>
            Save
          </button>
          {name && (
            <button type="button" className="tool-btn" onClick={() => setEditing(false)}>
              Cancel
            </button>
          )}
        </div>
      </form>
    );
  }

  return (
    <button
      type="button"
      className="whoami"
      onClick={() => {
        setDraft(name);
        setEditing(true);
      }}
      title="Change your name"
    >
      <UserRound size={16} />
      <span>{name}</span>
    </button>
  );
}

export function SideNav() {
  const pathname = usePathname();
  return (
    <aside className="sidenav">
      <div className="brand">
        <CodesignMark size={22} className="brand-mark" />
        <span className="wordmark">
          <b>CO</b>presentation
        </span>
        <small>by COdesign</small>
      </div>
      <nav>
        {LINKS.map(({ href, label, icon: Icon }) => {
          const on = href === '/' ? pathname === '/' || pathname.startsWith('/decks') : pathname.startsWith(href);
          return (
            <Link key={href} href={href} className={on ? 'on' : undefined} aria-current={on ? 'page' : undefined}>
              <Icon size={16} /> {label}
            </Link>
          );
        })}
      </nav>
      <WhoAmI />
    </aside>
  );
}
