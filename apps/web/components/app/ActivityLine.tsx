'use client';

import Link from 'next/link';
import { Bot, Copy, FilePen, FilePlus2, Import, Library, Sparkles, Trash2 } from 'lucide-react';
import type { ActivityItem } from '@pm-deck/shared';

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function ActivityLine({ a }: { a: ActivityItem }) {
  const deckLink = (
    <Link href={`/decks/${a.targetId}`}>
      <strong>{a.meta.client || a.meta.title || a.targetId}</strong>
    </Link>
  );
  /** "via Claude": a connected agent did it for them (older entries only say that one did). */
  const agent = a.meta.agent ?? (a.meta.via === 'mcp' && !a.meta.from ? 'Claude' : '');
  const via = agent && ` via ${agent}`;
  switch (a.verb) {
    case 'deck.deleted':
      return (
        <>
          <Trash2 size={15} /> <strong>{a.actor}</strong> deleted the deck for <strong>{a.meta.client || a.meta.title}</strong>
        </>
      );
    case 'deck.created':
      if (a.meta.from === 'builder') {
        return (
          <>
            <Sparkles size={15} /> <strong>{a.actor}</strong> generated a deck for {deckLink}
            {via}
          </>
        );
      }
      if (a.meta.from === 'duplicate') {
        return (
          <>
            <Copy size={15} /> <strong>{a.actor}</strong> duplicated the deck for {deckLink}
            {via}
          </>
        );
      }
      if (a.meta.from === 'import') {
        return (
          <>
            {agent ? <Bot size={15} /> : <Import size={15} />} <strong>{a.actor}</strong> {agent ? 'made' : 'imported'} a deck for {deckLink}
            {via}
          </>
        );
      }
      return agent ? (
        <>
          <Bot size={15} /> <strong>{a.actor}</strong> generated a deck for {deckLink}
          {via}
        </>
      ) : (
        <>
          <FilePlus2 size={15} /> <strong>{a.actor}</strong> created a deck for {deckLink}
        </>
      );
    case 'deck.updated':
      return (
        <>
          <FilePen size={15} /> <strong>{a.actor}</strong> edited the deck for {deckLink}
          {via && a.meta.agent ? via : ''}
        </>
      );
    case 'deck.imported':
      return (
        <>
          <Import size={15} /> The deck for {deckLink} moved to the database
        </>
      );
    case 'reference.added':
      return (
        <>
          <Library size={15} /> <strong>{a.actor}</strong> added{' '}
          <Link href={`/library?ref=${a.targetId}`}>
            <strong>{a.meta.siteName || 'a reference'}</strong>
          </Link>{' '}
          to the reference library{via}
        </>
      );
    default:
      return null;
  }
}

