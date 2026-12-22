/**
 * The API's address for things a slide loads straight from it (uploaded HTML designs). No session import: the
 * client player uses it too. Its offline file sets `window.__API_URL` (lib/exportDeck.ts), as the player bundle is
 * built without NEXT_PUBLIC_API_URL.
 */
declare global {
  interface Window {
    __API_URL?: string;
  }
}

export const apiBase = (): string =>
  (typeof window !== 'undefined' && window.__API_URL) || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
