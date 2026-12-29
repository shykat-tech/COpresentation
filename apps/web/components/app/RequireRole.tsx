'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ROLES, type Role } from '@pm-deck/shared';
import { useAuth } from '@/lib/auth';

/** Shows its children only to people with at least `min`; others get a short note. */
export function RequireRole({ min, children }: { min: Role; children: ReactNode }) {
  const { can } = useAuth();
  if (can(min)) return <>{children}</>;
  const label = ROLES.find((r) => r.value === min)?.label ?? min;
  return (
    <p className="notice">
      This needs the {label} role. Ask an Admin to change your role, or go back to <Link href="/decks">the decks</Link>.
    </p>
  );
}
