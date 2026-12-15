/** Who can do what. Admin: users + settings. PM: decks, references, works. Viewer: read and present. */
export type Role = 'admin' | 'pm' | 'viewer';

export const ROLES: { value: Role; label: string; desc: string }[] = [
  { value: 'admin', label: 'Admin', desc: 'Everything, plus people and settings' },
  { value: 'pm', label: 'PM', desc: 'Builds and edits decks, references and works' },
  { value: 'viewer', label: 'Viewer', desc: 'Opens, presents and downloads decks' },
];

const RANK: Record<Role, number> = { viewer: 0, pm: 1, admin: 2 };

/** True when `role` has at least the rights of `min`. */
export function roleAtLeast(role: Role | null | undefined, min: Role): boolean {
  return !!role && RANK[role] >= RANK[min];
}

export function isRole(v: unknown): v is Role {
  return v === 'admin' || v === 'pm' || v === 'viewer';
}

/** A signed-in person. */
export interface UserProfile {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string;
  role: Role;
  createdAt?: string;
  lastSeenAt?: string;
}
