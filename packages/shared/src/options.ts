/** The "type or pick" fields: what anyone types is remembered and offered in every form from then on. */
export const OPTION_KINDS = ['industry', 'siteType', 'section', 'service'] as const;
export type OptionKind = (typeof OPTION_KINDS)[number];
export type FieldOptions = Record<OptionKind, string[]>;

/** Offered from the start. */
export const STARTER_OPTIONS: FieldOptions = {
  industry: ['Conglomerate', 'Real estate', 'Manufacturing', 'Fashion & retail', 'FMCG', 'Banking & finance', 'Telecom', 'Hospitality', 'Healthcare', 'Education', 'Tech', 'Development / NGO'],
  siteType: ['Corporate', 'E-commerce', 'Real estate', 'Portfolio', 'SaaS', 'Brand identity', 'Hospitality', 'Education', 'Healthcare', 'NGO'],
  section: ['Hero', 'About', 'Services', 'Product listing', 'Product detail', 'Case studies', 'Team', 'Careers', 'Contact', 'Footer', 'Navigation', 'Checkout'],
  service: [],
};

/** One spelling of a value: no spaces around it, single spaces inside, 80 characters at most. */
export const cleanOption = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, 80) : '');
/** "fintech" and "Fintech" are one option. */
export const optionKey = (value: string) => cleanOption(value).toLowerCase();

/** Starter values and the given ones as one A–Z list per field, each once whatever its capitals (the first spelling wins). */
export function mergeOptions(...lists: FieldOptions[]): FieldOptions {
  const out = {} as FieldOptions;
  for (const kind of OPTION_KINDS) {
    const all = new Map<string, string>();
    for (const v of [STARTER_OPTIONS, ...lists].flatMap((l) => l[kind])) {
      const value = cleanOption(v);
      if (value && !all.has(optionKey(value))) all.set(optionKey(value), value);
    }
    out[kind] = [...all.values()].sort((a, b) => a.localeCompare(b));
  }
  return out;
}
