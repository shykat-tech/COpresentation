import type { DeckViews } from '@pm-deck/shared';

/** What a PM could do next about a sent deck, from who read what (Client views), with a message to start from. */
export function nextStep(v: DeckViews): { text: string; message: string } | null {
  if (!v.links) return null;
  if (!v.visits) {
    const days = v.sentAt ? Math.floor((Date.now() - new Date(v.sentAt).getTime()) / 864e5) : 0;
    return {
      text: days < 2 ? 'The link is new. Give them a day or two before you write again.' : `They have had the link for ${days} days. Send a short reminder, with the link in it.`,
      message: 'Hi, a quick note in case our proposal got buried in your inbox. It takes about five minutes to read. Shall I walk you through it on a call instead?',
    };
  }
  const top = [...v.slides].sort((a, b) => b.ms - a.ms)[0];
  if (top?.block === 'budget' || /price|pricing|budget|investment|cost/i.test(top?.label ?? '')) {
    return {
      text: 'They spent the most time on the price. Offer a short call about it while it’s fresh.',
      message: 'Thanks for reading the proposal. Shall we take fifteen minutes to go through the price together, and what could wait for a second phase?',
    };
  }
  return {
    text: `They spent the most time on “${top?.label ?? 'one slide'}”. Ask what they think of that part first.`,
    message: `Thanks for reading the proposal. I’d love to hear what you think of the “${top?.label ?? 'main'}” part. Do you have fifteen minutes this week?`,
  };
}
