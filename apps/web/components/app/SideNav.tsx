'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ThemeSwitch } from './ThemeToggle';
import { BriefcaseBusiness, History, LayoutTemplate, Library, LogOut, MonitorSmartphone, Settings, Sparkles, UserRound, Palette, Shapes } from 'lucide-react';
import { ROLES } from '@pm-deck/shared';
import { useAuth } from '@/lib/auth';
import { CodesignMark } from './CodesignMark';

const LINKS = [
  { href: '/', label: 'Decks', icon: Sparkles },
  { href: '/templates', label: 'Templates', icon: LayoutTemplate },
  { href: '/works', label: 'Works', icon: BriefcaseBusiness },
  { href: '/logos', label: 'Logos', icon: Shapes },
  { href: '/library', label: 'Reference library', icon: Library },
  { href: '/mockups', label: 'Mockups', icon: MonitorSmartphone },
  { href: '/brand-kits', label: 'Brand kits', icon: Palette },
  { href: '/activity', label: 'Activity', icon: History },
  { href: '/settings', label: 'Settings', icon: Settings },
];

function WhoAmI() {
  const { me, signOut } = useAuth();
  const role = ROLES.find((r) => r.value === me.role);
  return (
    <div className="whoami">
      {me.avatarUrl ? (
        // Google profile pictures are on Google's CDN; next/image would need its domain configured.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={me.avatarUrl} alt="" className="whoami-avatar" referrerPolicy="no-referrer" />
      ) : (
        <span className="whoami-avatar">
          <UserRound size={15} />
        </span>
      )}
      <span className="whoami-text" title={me.email}>
        <b>{me.name || me.email}</b>
        <small>{role?.label ?? me.role}</small>
      </span>
      <button type="button" className="icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out">
        <LogOut size={15} />
      </button>
    </div>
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
            <Link
              key={href}
              href={href}
              className={on ? 'on' : undefined}
              aria-current={on ? 'page' : undefined}
              aria-label={label}
              title={label}
            >
              <Icon size={16} /> <span className="nav-label">{label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="sidenav-foot">
        <ThemeSwitch />
        <WhoAmI />
      </div>
    </aside>
  );
}
