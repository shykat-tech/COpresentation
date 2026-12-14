import type { Deck, DeckElement } from '@pm-deck/shared';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    cache: 'no-store',
  });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.message) message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    } catch {
      /* not json */
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export type DeckSummary = Pick<Deck, 'id' | 'title' | 'client' | 'createdBy' | 'createdVia' | 'updatedAt'>;

export interface AiSettings {
  provider: string;
  providerName: string;
  model: string;
  connected: boolean;
  locked: boolean;
  lockedReason: string;
}

export const api = {
  listDecks: () => request<DeckSummary[]>('/decks'),
  getDeck: (id: string) => request<Deck>(`/decks/${id}`),
  saveDeck: (deck: Deck) => request<Deck>(`/decks/${deck.id}`, { method: 'PUT', body: JSON.stringify(deck) }),
  resetDeck: (id: string) => request<Deck>(`/decks/${id}/reset`, { method: 'POST' }),
  editElement: (body: {
    element: DeckElement;
    instruction: string;
    context?: Record<string, string | undefined>;
  }) =>
    request<{ element: DeckElement }>('/ai/edit-element', { method: 'POST', body: JSON.stringify(body) }),
  aiSettings: () => request<AiSettings>('/settings/ai'),
};
