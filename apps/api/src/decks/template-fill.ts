import type { SlideFill } from '@pm-deck/shared';

/**
 * What the deck builder does with each page of the proposal templates: written for the client (with what the page is
 * for), kept as COdesign's own, or filled from the reference library. Stored on the slides (`Slide.fill`), so copies of
 * these templates behave the same and a PM can change it per page in the editor.
 */
const write = (guide: string): SlideFill => ({ mode: 'write', guide });
const keep: SlideFill = { mode: 'keep' };
const references: SlideFill = { mode: 'references' };

const DEMO = 'The demo on this page is an example of the client’s product or service at work: make it theirs.';

export const PAGE_FILL: Record<string, SlideFill> = {
  // ---------- Graphite ----------
  's-graphite-cover': write('The cover. The big line is the kind of project in 1–3 words, in capitals, e.g. "WEBSITE REVAMP". Keep "PREPARED BY COdesign · " and put this month and year after it.'),
  's-graphite-contents': write('The table of contents. The parts of the deck stay (brief, CO-Factors, CO for All model, how we work, investment & terms); the line under each says what it covers for this client.'),
  's-graphite-audiences': write('What the new website must do for the client’s three main audiences: what each asks, where they land, what we want them to do. The title is the idea that ties them together.'),
  's-graphite-voice': write('Two voice options for the client’s writing, each with one sample line in quotes, and a line on their tagline or messaging.'),
  's-graphite-website': write('Opens the part on the website itself: one calm sentence on what kind of site it will be for this client.'),
  's-graphite-sitemap': write('The proposed sitemap: eight sections with their pages, specific to this client. The line under the title lists what the home page shows.'),
  's-graphite-cofactors': keep,
  's-graphite-speed': keep,
  's-graphite-mobile': keep,
  's-graphite-ownership': keep,
  's-graphite-library': keep,
  's-graphite-effort': keep,
  's-graphite-components': keep,
  's-graphite-whatyouget': keep,
  's-graphite-specs': write('The technical specification for this project: front end, CMS, hosting, forms, analytics, search and quality, or what this project needs instead (an app, a shop). Proven tools; follow any platform the brief names.'),
  's-graphite-lookfeel': references,
  's-graphite-ref-home1': references,
  's-graphite-ref-home2': references,
  's-graphite-ref-home3': references,
  's-graphite-ref-business': references,
  's-graphite-ref-sustain': references,
  's-graphite-ref-news': references,
  's-graphite-workflow': keep,
  's-graphite-timeline': write('The five phases and their weeks for this project. The title says how many weeks in total; the weeks on the cards follow each other (they may overlap, never leave a gap) and end at that total. Use the client’s deadline if the brief gives one.'),
  's-graphite-budget': write('Project phases and working days for this client. Never write prices: the PM fills in the costs. The subtotal’s working days are the sum of the rows, or less when phases overlap.'),
  's-graphite-rates': keep,
  's-graphite-payment': keep,
  's-graphite-terms1': keep,
  's-graphite-questions': write('Eight things we need from the client before we begin, each with a short line: the open questions of this brief.'),
  's-graphite-next': write('Three next steps from this proposal to the kick-off. Keep COdesign’s contact lines as they are.'),
  's-graphite-closing': keep,
  // ---------- Line ----------
  's-line-1': write('The cover: the promise of the project in one short sentence over two lines (keep the line break).'),
  's-line-2': write(`The problem the client’s customers have today, as one sharp sentence and a short explanation. ${DEMO}`),
  's-line-3': write(`How the product or service works, step by step. ${DEMO}`),
  's-line-4': write(`The part people will enjoy choosing or customising. ${DEMO}`),
  's-line-5': write(`The doubt it takes away: proof that it fits, works or is right for them. ${DEMO}`),
  's-line-6': write(`How the client’s own material becomes part of it, in three steps. ${DEMO}`),
  's-line-7': write(`What the experience feels like from the inside. ${DEMO}`),
  's-line-8': write(`What the client brings, and what happens with it. ${DEMO}`),
  's-line-9': write(`Where it lives and how it becomes the client’s own: four points. ${DEMO}`),
  's-line-10': write('Getting started, in four small steps from a first look to going live.'),
  's-line-11': write('Investment option 1: a one-time setup with an annual fee from year two. Plan names, what each includes and the add-ons fit this project. An add-on that belongs to a bigger plan has exactly the same words in both places. Never write prices.'),
  's-line-12': write('Investment option 2: a subscription. The same plans and add-ons as option 1, word for word. Never write prices.'),
  's-line-13': write('COdesign’s terms. Keep every term, its number and its wording exactly; change only the words that name the other client’s material or product (floor plans, product photos, models) to this client’s.'),
  's-line-14': write('The closing line: three to five warm words that play on the client’s world. Keep the button’s arrow.'),
};
