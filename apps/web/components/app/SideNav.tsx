'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Blend, Cable, BriefcaseBusiness, Compass, History, House, LayoutTemplate, LogOut, MonitorSmartphone, Presentation, Settings, Shapes, UserRound } from 'lucide-react';
import { ROLES } from '@pm-deck/shared';
import { useAuth } from '@/lib/auth';
import { ProductMark } from './ProductMark';
import { ThemeSwitch } from './ThemeToggle';

/** Where people work, then what they build decks from, each by its own name; connecting Claude, Activity and Settings sit at the foot. */
const LINKS = [
  { href: '/', label: 'Home', icon: House },
  { href: '/decks', label: 'Decks', icon: Presentation },
  { href: '/templates', label: 'Templates', icon: LayoutTemplate },
];
const LIBRARY = [
  { href: '/works', label: 'Works', icon: BriefcaseBusiness },
  { href: '/library', label: 'References', icon: Compass },
  { href: '/logos', label: 'Logos', icon: Shapes },
  { href: '/mockups', label: 'Mockups', icon: MonitorSmartphone },
  { href: '/brand-kits', label: 'Client brands', icon: Blend },
];
const FOOT = [
  { href: '/agents', label: 'Connect Claude', icon: Cable },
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
        <LogOut size={16} />
      </button>
    </div>
  );
}

export function SideNav() {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  // on phones the links are one row that scrolls: bring the open page's link into it
  useEffect(() => {
    const show = () => {
      const row = nav.current;
      const on = row?.querySelector<HTMLElement>('a.on');
      if (row && on && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
    };
    show();
    // the interface font makes the links wider once it has loaded
    void document.fonts.ready.then(show);
  }, [pathname]);
  const link = ({ href, label, icon: Icon }: (typeof LINKS)[number]) => {
    const on = href === '/' ? pathname === '/' : pathname.startsWith(href);
    return (
      <Link key={href} href={href} className={on ? 'on' : undefined} aria-current={on ? 'page' : undefined} aria-label={label} title={label}>
        <Icon size={17} strokeWidth={1.6} /> <span className="nav-label">{label}</span>
      </Link>
    );
  };
  return (
    <aside className="sidenav">
      <div className="sidenav-top">
        <Link href="/" className="brand-link" aria-label="COpresentation, home">
          <ProductMark />
        </Link>
        <nav ref={nav} aria-label="Main menu">
          {LINKS.map(link)}
          <span className="nav-head">Library</span>
          {LIBRARY.map(link)}
          <span className="nav-gap" />
          {FOOT.map(link)}
        </nav>
      </div>
      <div className="sidenav-foot">
        <ThemeSwitch compact />
        <WhoAmI />
      </div>
    </aside>
  );
}
