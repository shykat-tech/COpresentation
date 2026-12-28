/** "Replace the whole deck" (editor): another deck's slides and look in this one's place. */
import type { Deck, Slide } from './deck';

/** Page ids of imports made before every import had its own: two such decks share them without sharing any slide. */
const SHARED_PAGE_ID = /^p-\d+$/;

/** Slides whose id means another slide in `current` get a new one; links between the slides follow. */
function ownIds(slides: Slide[], current: Deck): Slide[] {
  const taken = new Set(current.slides.map((s) => s.id));
  const tag = Math.random().toString(36).slice(2, 6);
  const renamed = new Map(slides.filter((s) => SHARED_PAGE_ID.test(s.id) && taken.has(s.id)).map((s) => [s.id, s.id.replace('p-', `p-${tag}-`)]));
  if (!renamed.size) return slides;
  const text = JSON.stringify(slides).replace(/"#slide:(p-\d+)"/g, (all, id: string) => (renamed.has(id) ? `"#slide:${renamed.get(id)}"` : all));
  return (JSON.parse(text) as Slide[]).map((s) => ({ ...s, id: renamed.get(s.id) ?? s.id }));
}

/**
 * `incoming`'s slides and look (page colors, brand colors, fonts, motion) in `current`, which stays the same deck: its
 * id (so its share links and comments), title, client with logo, owner, research and brief. It goes back to draft: what
 * was reviewed is not what it shows now.
 */
export function replaceDeck(current: Deck, incoming: Deck): Deck {
  const { templateId: _template, ...kept } = current;
  // Only slides made here follow the audience settings (intro, services…): they need the ones they were shown with.
  const { review: _review, ...settings } = incoming.slides.some((s) => !s.fixed) ? incoming.settings : current.settings;
  const brandKit = incoming.theme.brandKit ?? current.theme.brandKit;
  return {
    ...kept,
    ...(incoming.templateId ? { templateId: incoming.templateId } : {}),
    theme: { ...incoming.theme, ...(brandKit ? { brandKit } : {}) },
    settings,
    slides: incoming.id === current.id ? incoming.slides : ownIds(incoming.slides, current),
  };
}
