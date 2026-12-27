/** The "type or pick" fields: what anyone types is remembered and offered in every form from then on. */
export const OPTION_KINDS = ['industry', 'siteType', 'section', 'service'] as const;
export type OptionKind = (typeof OPTION_KINDS)[number];

export interface FieldOption {
  value: string;
  /** Its row in the list of typed values; '' for a starter value, and one only known from where it is used. */
  id: string;
  /** Where it is used now ("2 references, 1 logo"; not for starter values): it can leave the list once nothing uses it. */
  usedBy?: string;
}
export type FieldOptions = Record<OptionKind, FieldOption[]>;
/** One use of a value: in which kind of thing ("reference"). */
export type OptionUse = { kind: OptionKind; value: unknown; where: string };

/** Typed by someone and used nowhere: it can be taken off the list. */
export const canRemoveOption = (o: FieldOption) => Boolean(o.id) && !o.usedBy;

/** Offered from the start. */
export const STARTER_OPTIONS: Record<OptionKind, string[]> = {
  industry: ['Conglomerate', 'Real estate', 'Manufacturing', 'Fashion & retail', 'FMCG', 'Banking & finance', 'Telecom', 'Hospitality', 'Healthcare', 'Education', 'Tech', 'Development / NGO'],
  siteType: ['Corporate', 'E-commerce', 'Real estate', 'Portfolio', 'SaaS', 'Brand identity', 'Hospitality', 'Education', 'Healthcare', 'NGO'],
  section: ['Hero', 'About', 'Services', 'Product listing', 'Product detail', 'Case studies', 'Team', 'Careers', 'Contact', 'Footer', 'Navigation', 'Checkout'],
  service: [],
};

/** One spelling of a value: no spaces around it, single spaces inside, 80 characters at most. */
export const cleanOption = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, 80) : '');
/** "fintech" and "Fintech" are one option. */
export const optionKey = (value: string) => cleanOption(value).toLowerCase();

/** Starter values, values in use and typed ones as one A–Z list per field, each once whatever its capitals (the first spelling wins). */
export function mergeOptions(uses: OptionUse[] = [], typed: { id: string; kind: string; value: string }[] = []): FieldOptions {
  const out = {} as FieldOptions;
  for (const kind of OPTION_KINDS) {
    const all = new Map<string, FieldOption>();
    for (const value of STARTER_OPTIONS[kind]) all.set(optionKey(value), { value, id: '' });
    const starter = new Set(all.keys());
    const counts = new Map<string, Map<string, number>>();
    for (const u of uses) {
      const value = cleanOption(u.value);
      const key = optionKey(value);
      if (u.kind !== kind || !key || starter.has(key)) continue;
      if (!all.has(key)) all.set(key, { value, id: '' });
      const at = counts.get(key) ?? new Map<string, number>();
      counts.set(key, at.set(u.where, (at.get(u.where) ?? 0) + 1));
    }
    for (const [key, at] of counts) all.get(key)!.usedBy = [...at].map(([where, n]) => `${n} ${where}${n > 1 ? 's' : ''}`).join(', ');
    for (const t of typed) {
      const key = optionKey(t.value);
      if (t.kind !== kind || !key || starter.has(key)) continue;
      const known = all.get(key);
      if (known) known.id = t.id;
      else all.set(key, { value: cleanOption(t.value), id: t.id });
    }
    out[kind] = [...all.values()].sort((a, b) => a.value.localeCompare(b.value));
  }
  return out;
}
