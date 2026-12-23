import type { Content, ContentNode, ImageElement, TextElement } from './deck';
import type { LogoLink, LogoScope } from './logos';

/**
 * COdesign's clients on the "Trusted By" slide with their own logos, from the companies' websites
 * (`apps/web/public/clients/`): one version for dark pages, one for light. Linked like a library logo; the ids are not
 * library ids, so the library never replaces them.
 */
interface ClientLogo {
  id: string;
  name: string;
  scope: LogoScope;
  /** File name; `-light` / `-dark` before the extension unless `one` file works on both. */
  file: string;
  one?: boolean;
  /** Other spellings used in decks. */
  also?: string[];
}

export const CLIENT_LOGOS: ClientLogo[] = [
  { id: 'prothom-alo', name: 'Prothom Alo', scope: 'local', file: 'prothom-alo.svg' },
  { id: 'brac', name: 'BRAC', scope: 'local', file: 'brac.svg', one: true },
  { id: 'toyota', name: 'Toyota', scope: 'local', file: 'toyota.svg' },
  { id: 'navana', name: 'Navana', scope: 'local', file: 'navana.svg', also: ['navana group'] },
  { id: 'rancon', name: 'Rancon', scope: 'local', file: 'rancon.png', also: ['rancon group'] },
  { id: 'rangs', name: 'Rangs Group', scope: 'local', file: 'rangs.svg', also: ['rangs'] },
  { id: 'shasha', name: 'Shasha Denims', scope: 'local', file: 'shasha.svg', also: ['shasha denim'] },
  { id: 'desh', name: 'Desh Group', scope: 'local', file: 'desh.svg', one: true, also: ['desh group of companies'] },
  { id: 'transcom', name: 'Transcom Group', scope: 'local', file: 'transcom.svg', also: ['transcom'] },
  { id: 'east-coast', name: 'East Coast Group', scope: 'local', file: 'east-coast.svg' },
  { id: 'praava', name: 'Praava Health', scope: 'local', file: 'praava.svg' },
  { id: 'sajida', name: 'Sajida Foundation', scope: 'local', file: 'sajida.svg' },
  { id: 'shanta', name: 'Shanta Holdings', scope: 'local', file: 'shanta.svg' },
  { id: 'bata', name: 'Bata Global', scope: 'international', file: 'bata.svg', also: ['bata'] },
];

const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const byName = new Map(CLIENT_LOGOS.flatMap((c) => [c.name, ...(c.also ?? [])].map((n) => [key(n), c] as const)));

function clientOf(c: ClientLogo): Content {
  const url = (tone: string) => `/clients/${c.one ? c.file : c.file.replace('.', `-${tone}.`)}`;
  const logo: LogoLink = { id: `client:${c.id}`, name: c.name, onLight: url('light'), onDark: url('dark') };
  const name: TextElement = { kind: 'text', role: 'label', value: c.name };
  const image: ImageElement = { kind: 'image', src: logo.onLight!, alt: `${c.name} logo`, frame: 'none', logo };
  return { name, logo: image } as unknown as Content;
}

/** The clients of one group, with their logos. */
export const clientWall = (scope: LogoScope): ContentNode => CLIENT_LOGOS.filter((c) => c.scope === scope).map(clientOf) as unknown as ContentNode;

type Client = { name?: TextElement; logo?: ImageElement };

/**
 * Older decks named their clients in type: the ones we have logos for get them ("Toyota · Navana" becomes two). Clients
 * with a picture, and names we don't know, stay as they are. Returns null when there is nothing to do.
 */
export function withClientLogos(list: ContentNode[]): ContentNode[] | null {
  let found = false;
  const out = list.flatMap((item) => {
    const c = (item ?? {}) as Client;
    if (c.logo?.src || !c.name?.value) return [item];
    const names = byName.has(key(c.name.value)) ? [c.name.value] : c.name.value.split(/\s*[·/&]\s*/);
    const known = names.map((n) => byName.get(key(n)));
    if (!known.every(Boolean)) return [item];
    found = true;
    // A client switched off on this slide stays off.
    return known.map((k) => {
      const next = clientOf(k!) as unknown as Required<Client>;
      return (c.name!.hidden || c.logo?.hidden ? { ...next, logo: { ...next.logo, hidden: true } } : next) as unknown as ContentNode;
    });
  });
  return found ? out : null;
}
