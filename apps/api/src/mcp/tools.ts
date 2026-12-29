import { HttpException, Logger } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z, type ZodRawShape } from 'zod';
import { FONTS, roleAtLeast, SCENE_NAMES, type LogoItem, type MockupItem, type WorkItem } from '@pm-deck/shared';
import { plainError } from '../ai/claude-errors';
import type { BuilderService } from '../builder/builder.service';
import type { BrandKitsService, ShareService } from '../collab/collab.module';
import type { DecksService } from '../decks/decks.service';
import type { JobsService } from '../jobs/jobs.module';
import type { LogosService } from '../logos/logos.module';
import type { MockupsService } from '../mockups/mockups.module';
import type { ReferencesService } from '../references/references.service';
import type { WorksService } from '../works/works.module';
import type { AgentService, Who } from './agent.service';
import { DESIGN_GUIDE, INSTRUCTIONS } from './guide';
import { webUrl } from './urls';

export interface ToolServices {
  agents: AgentService;
  decks: DecksService;
  builder: BuilderService;
  jobs: JobsService;
  refs: ReferencesService;
  works: WorksService;
  logos: LogosService;
  mockups: MockupsService;
  kits: BrandKitsService;
  share: ShareService;
}

const log = new Logger('Agents');
const deck = z.string().min(1).max(100).describe('Deck id (list_decks)');
const slideId = z.string().min(1).max(100);
const slideIds = z.array(slideId).max(200);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const service = z.enum(['tech', 'design']);
const font = z.enum(FONTS.map((f) => f.id) as [string, ...string[]]);
const HTML_MAX = 5_000_000;

const has = (q: string, ...fields: (string | undefined)[]) => {
  const all = fields.join(' ').toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .every((w) => all.includes(w));
};

/** One MCP server for one request, with the tools this person's role allows. */
export function serverFor(who: Who, s: ToolServices): McpServer {
  const server = new McpServer({ name: 'copresentation', title: 'COpresentation', version: '1.0.0', websiteUrl: webUrl() }, { instructions: INSTRUCTIONS });
  // The library's own signature works the inputs' types out again, too deep for TypeScript; `tool` below has them already.
  const register = server.registerTool.bind(server) as unknown as (name: string, config: object, run: (input: unknown) => Promise<CallToolResult>) => void;
  const edits = roleAtLeast(who.user.role, 'pm');

  /** `kind`: read = changes nothing; add = makes something new; change = alters what is there (a version is kept). */
  const tool = <S extends ZodRawShape>(
    name: string,
    kind: 'read' | 'add' | 'change',
    title: string,
    description: string,
    inputSchema: S,
    run: (input: z.infer<z.ZodObject<S>>) => unknown,
    outside = false,
  ) => {
    if (kind !== 'read' && !edits) return;
    const answer = async (input: unknown): Promise<CallToolResult> => {
      try {
        const out = await run(input as z.infer<z.ZodObject<S>>);
        return { content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out, null, 1) }] };
      } catch (err) {
        // Our own messages explain themselves; anything else is for the log, not for the agent.
        if (!(err instanceof HttpException)) log.error(`${name}: ${(err as Error).stack ?? err}`);
        return { isError: true, content: [{ type: 'text', text: plainError(err, 'That didn’t work on our side. Try again in a moment.') }] };
      }
    };
    register(
      name,
      {
        title,
        description,
        inputSchema,
        annotations: { title, readOnlyHint: kind === 'read', destructiveHint: kind === 'change', idempotentHint: kind === 'read', openWorldHint: outside },
      },
      answer,
    );
  };

  // ---------- reading ----------

  tool(
    'list_decks',
    'read',
    'List decks',
    'The team’s pitch decks, last edited first: id, client, title, stage, link. Search by client, title, industry or maker.',
    {
      query: z.string().max(200).optional(),
      stage: z.enum(['draft', 'sent', 'won', 'lost']).optional(),
      mine: z.boolean().optional().describe('Only decks this person made'),
      limit: z.number().int().min(1).max(100).optional(),
    },
    (i) => s.agents.list(who, i),
  );

  tool('get_deck', 'read', 'Read a deck', 'A deck’s client, look, brief and all its slides in short (id, name, first words, hidden or not). Slide ids for the other tools come from here.', { deck }, (i) =>
    s.agents.overview(i.deck),
  );

  tool(
    'get_slide',
    'read',
    'Read a slide',
    'Everything written on one slide, each text with the path edit_slide needs, plus tables, the data of interactive parts and speaker notes. Texts like {client} fill themselves in.',
    { deck, slide: slideId },
    (i) => s.agents.slide(i.deck, i.slide),
  );

  tool(
    'search_library',
    'read',
    'Search the library',
    'COdesign’s libraries. works = past projects (case studies) · references = picked website sections to show as inspiration · logos = client logos · mockups = device photos · brand_kits = client colors and fonts · templates = deck designs for create_deck.',
    {
      kind: z.enum(['works', 'references', 'logos', 'mockups', 'brand_kits', 'templates']),
      query: z.string().max(200).optional().describe('Words that must all appear'),
      industry: z.string().max(80).optional(),
      service: service.optional().describe('references only: tech or design (shown as "Creative")'),
      limit: z.number().int().min(1).max(100).optional(),
    },
    async ({ kind, query = '', industry = '', service, limit = 30 }) => {
      const cut = <T, R>(items: T[], keep: (x: T) => boolean, show: (x: T) => R) => {
        const hits = items.filter(keep);
        return { found: hits.length, items: hits.slice(0, limit).map(show) };
      };
      if (kind === 'works')
        return cut<WorkItem, unknown>(
          await s.works.list(),
          (w) => has(query, w.name, w.client, w.industry, w.year, ...w.services) && has(industry, w.industry),
          (w) => ({ id: w.id, name: w.name, client: w.client, industry: w.industry, year: w.year, services: w.services, url: w.url }),
        );
      if (kind === 'references')
        return cut(
          await s.refs.list({ ...(service ? { service } : {}) }),
          (r) => has(query, r.siteName, r.siteType, r.section, r.industry, r.notes, r.url) && has(industry, r.industry),
          (r) => ({ id: r.id, site: r.siteName, url: r.url, type: r.siteType, section: r.section, service: r.service, industry: r.industry, rating: r.rating, why: r.notes }),
        );
      if (kind === 'logos')
        return cut<LogoItem, unknown>(
          await s.logos.list(),
          (l) => has(query, l.name, l.industry, l.scope, ...l.tags) && has(industry, l.industry),
          (l) => ({ id: l.id, client: l.name, industry: l.industry, scope: l.scope, picture: l.onLight }),
        );
      if (kind === 'mockups') return cut<MockupItem, unknown>(await s.mockups.list(), (m) => has(query, m.label, m.device), (m) => ({ id: m.id, name: m.label, device: m.device }));
      if (kind === 'brand_kits') return cut(await s.kits.list(), (k) => has(query, k.name), (k) => ({ id: k.id, name: k.name, colors: k.colors, fonts: k.fonts }));
      return cut(await s.decks.listTemplates(), (t) => has(query, t.title, t.template?.description), (t) => ({ id: t.id, name: t.title, description: t.template?.description, official: !!t.template?.official }));
    },
  );

  tool('get_deck_views', 'read', 'See how clients read a deck', 'Who opened the share links, how long they stayed and on which slides.', { deck }, (i) => s.share.deckViews(i.deck));

  tool('list_versions', 'read', 'List a deck’s versions', 'Earlier states of a deck, newest first, for restore_version.', { deck }, async (i) =>
    (await s.decks.listVersions(i.deck)).slice(0, 50).map((v) => ({ id: v.id, name: v.name || 'Autosave', by: v.createdBy, at: v.createdAt })),
  );

  tool('check_progress', 'read', 'Check a job', 'How a job (research, writing or importing a deck) is going. Waits up to 25 seconds for news. When done it holds the research, or the new deck’s id and link.', { job: z.string().uuid() }, (i) =>
    s.agents.progress(i.job),
  );

  tool('design_guide', 'read', 'How to design for COpresentation', 'How to write a deck as one HTML file so it comes in cleanly, what a COdesign pitch holds, and the rules for interactive elements. Read it before create_deck_from_html, get_upload_link or add_interactive.', {}, () => DESIGN_GUIDE);

  // ---------- making ----------

  tool(
    'research_client',
    'add',
    'Research a client',
    'Reads the client’s website and (focused, deep) searches the web: business, audiences, competitors, what is weak on their site. Takes 1–5 minutes and uses COdesign’s Claude account. Answers with a job id; give that id to create_deck as research_job.',
    {
      client: z.string().min(1).max(120),
      website: z.string().max(500).optional(),
      industry: z.string().max(80).optional(),
      depth: z.enum(['quick', 'focused', 'deep']).optional(),
      focus: z.string().max(2000).optional().describe('What to look into, what is known already'),
    },
    (i) => ({ job: s.builder.startResearch({ client: { name: i.client, website: i.website, industry: i.industry ?? '' }, depth: i.depth ?? 'quick', context: i.focus }).id, next: 'Call check_progress.' }),
    true,
  );

  tool(
    'create_deck',
    'add',
    'Write a new deck',
    'COpresentation writes a whole pitch deck for a client in a house template and saves it on the Decks page. Put everything you know into the brief: the client’s own words, goals, scope, your research. Takes 2–6 minutes and uses COdesign’s Claude account. Answers with a job id.',
    {
      client: z.string().min(1).max(120),
      brief: z.string().min(1).max(20000),
      website: z.string().max(500).optional(),
      industry: z.string().max(80).optional(),
      relationship: z.enum(['new', 'existing', 'retainer']).optional().describe('new (default) introduces COdesign at length; existing and retainer keep it short'),
      services: z.array(service).min(1).optional().describe('tech (default), design, or both'),
      brand_color: hex.optional(),
      notes: z.string().max(5000).optional().describe('For the team, not the client: deadline, constraints, tone'),
      template: z.string().max(80).optional().describe('Template id (search_library, templates). Unset = the house template'),
      own_design: z.string().max(1000).optional().describe('Instead of a template: the look Claude should design'),
      research_job: z.string().uuid().optional().describe('A finished research_client job'),
    },
    async (i) => {
      const research = i.research_job ? s.jobs.get(i.research_job).research : undefined;
      const job = await s.builder.startGenerate(
        {
          input: {
            client: { name: i.client, website: i.website, industry: i.industry ?? '' },
            relationship: i.relationship ?? 'new',
            services: i.services ?? ['tech'],
            brandColor: i.brand_color,
            brief: i.brief,
            notes: i.notes ?? '',
            templateId: i.template,
            ...(i.own_design ? { design: 'ai' as const, designHint: i.own_design } : {}),
          },
          research,
        },
        who.actor,
      );
      return { job: job.id, ...(i.research_job && !research ? { note: 'The research wasn’t finished, so the deck is written without it.' } : {}), next: 'Call check_progress.' };
    },
    true,
  );

  tool(
    'create_deck_from_html',
    'add',
    'Turn your HTML into a deck',
    'A deck you designed as one self-contained HTML file becomes a deck in COpresentation, page for page, with editable texts and working interactive parts. Read design_guide first. If you can run commands, use get_upload_link instead. With replace_deck it takes that deck’s place (link, client and comments stay; the old slides are kept as a version). Answers with a job id.',
    {
      html: z.string().min(50).max(HTML_MAX),
      title: z.string().max(160).optional(),
      client: z.string().max(120).optional(),
      replace_deck: deck.optional().describe('Deck id whose slides this design replaces'),
    },
    async (i) => ({
      job: (await s.agents.bringIn(Buffer.from(i.html, 'utf8'), `${(i.title || 'deck').replace(/[^\w .-]+/g, ' ').trim() || 'deck'}.html`, who, i.replace_deck, i)).id,
      next: 'Call check_progress.',
    }),
  );

  tool(
    'get_upload_link',
    'add',
    'Upload a deck file',
    'A one-time address to upload a finished deck (.html, .pdf, or a .zip of HTML, PDF or pictures) from disk with curl. It becomes a new deck, or replaces the slides of replace_deck (the old ones are kept as a version).',
    { file_name: z.string().min(1).max(200).describe('With its extension'), replace_deck: deck.optional() },
    (i) => s.agents.uploadLink(who, i.file_name, i.replace_deck),
  );

  tool('duplicate_deck', 'add', 'Duplicate a deck', 'A copy of a deck, for a new direction or another audience.', { deck }, async (i) => {
    const copy = await s.decks.duplicate(i.deck, who.actor);
    return { deck: copy.id, title: copy.title, link: s.agents.deckUrl(copy.id) };
  });

  tool(
    'add_reference',
    'add',
    'Save a reference site',
    'Adds a website to the reference library: COpresentation photographs it and picks the section to show. Write in notes why it is good.',
    {
      url: z.string().url().max(1000),
      site_name: z.string().max(120).optional(),
      site_type: z.string().max(80).optional().describe('e-commerce, portfolio, real estate…'),
      section: z.string().max(80).optional().describe('Hero, product listing, about…'),
      service: service.optional(),
      industry: z.string().max(80).optional(),
      rating: z.number().int().min(1).max(5).optional(),
      notes: z.string().max(1000).optional(),
    },
    async ({ site_name, site_type, ...i }) => {
      const r = await s.refs.create({ ...i, siteName: site_name, siteType: site_type }, who.actor);
      return { id: r.id, note: 'The picture is being taken; it takes a minute.', link: `${webUrl()}/library?ref=${r.id}` };
    },
    true,
  );

  // ---------- changing a deck ----------

  tool(
    'edit_slide',
    'change',
    'Rewrite a slide’s words',
    'New words on one slide, by path (from get_slide). Keep each text about as long as the one it replaces, or it may not fit. An empty text switches that element off. A table cell is "<table path>.rows.<row>.<column>", counted from 0. Never write prices unless the person gave them.',
    {
      deck,
      slide: slideId,
      texts: z.array(z.object({ path: z.string().min(1).max(200), text: z.string().max(4000) })).max(200).optional(),
      data: z
        .array(z.object({ path: z.string().min(1).max(200), data: z.record(z.unknown()) }))
        .max(10)
        .optional()
        .describe('For interactive parts: their whole data object, same keys, with your changes'),
      notes: z.string().max(5000).optional().describe('Speaker notes: only the presenter sees them'),
      label: z.string().max(60).optional().describe('The slide’s name in the editor'),
    },
    ({ deck: id, slide, ...edit }) => s.agents.editSlide(id, slide, edit, who),
  );

  tool(
    'edit_deck',
    'change',
    'Change a deck',
    'Changes across a deck, only the fields you give: title, client name, show or hide slides, their order, looks (page color, style, background scene, transition), text style by role, find and replace, fonts and brand color, and new slides as copies of a slide whose layout fits.',
    {
      deck,
      title: z.string().max(160).optional(),
      client: z.string().max(120).optional(),
      show: slideIds.optional(),
      hide: slideIds.optional(),
      order: slideIds.optional().describe('All slide ids in their new order'),
      replace: z.array(z.object({ find: z.string().min(1).max(200), replace: z.string().max(400) })).max(50).optional().describe('The same words changed everywhere (case-sensitive)'),
      looks: z
        .array(
          z.object({
            ids: slideIds,
            surface: z.enum(['deck', 'dark', 'light', 'brand']).optional(),
            color: hex.optional().describe('Own page color'),
            style: z.enum(['auto', 'regular', 'premium', 'immersive']).optional().describe('immersive = a moving background scene'),
            accent: z.enum(['neutral', 'brand']).optional(),
            scene: z.enum(SCENE_NAMES as unknown as [string, ...string[]]).optional(),
            transition: z.enum(['cut', 'fade', 'push', 'zoom']).optional(),
          }),
        )
        .max(100)
        .optional(),
      texts: z
        .array(
          z.object({
            ids: slideIds,
            roles: z.array(z.enum(['eyebrow', 'title', 'subtitle', 'body', 'label', 'quote', 'stat'])).min(1),
            scale: z.number().min(0.5).max(2).optional().describe('Against now: 1.15 = 15% larger'),
            weight: z.number().int().min(200).max(800).optional(),
            color: hex.optional(),
            font: z.union([z.enum(['display', 'body']), font]).optional(),
            upper: z.enum(['yes', 'no']).optional(),
            italic: z.enum(['yes', 'no']).optional(),
            align: z.enum(['left', 'center', 'right']).optional(),
          }),
        )
        .max(50)
        .optional(),
      theme: z
        .object({ brand: hex.optional(), headingFont: font.optional(), textFont: font.optional(), transition: z.enum(['cut', 'fade', 'push', 'zoom']).optional() })
        .optional(),
      add: z
        .array(z.object({ after: slideId.optional().describe('Unset = first'), like: slideId.describe('The slide whose design it copies'), label: z.string().min(1).max(60) }))
        .max(8)
        .optional(),
    },
    ({ deck: id, ...change }) => s.agents.editDeck(id, change, who),
  );

  tool(
    'add_interactive',
    'change',
    'Add an interactive element',
    'Puts a working HTML element (calculator, demo, prototype screen, animated chart…) on a new slide, or on an existing one. Read design_guide for the rules. It runs live when presented.',
    {
      deck,
      html: z.string().min(20).max(400 * 1024),
      name: z.string().min(1).max(60),
      slide: slideId.optional().describe('Existing slide; unset = a new slide'),
      after: slideId.optional().describe('New slide: which one it follows; unset = at the end'),
      title: z.string().max(160).optional().describe('New slide: its heading'),
      box: z
        .object({ x: z.number().min(0).max(95), y: z.number().min(0).max(95), w: z.number().min(5).max(100), h: z.number().min(5).max(100) })
        .optional()
        .describe('Place and size in % of the slide'),
    },
    ({ deck: id, ...input }) => s.agents.addInteractive(id, input, who),
  );

  tool(
    'add_from_library',
    'change',
    'Add works or references to a deck',
    'Past works become case study slides; references go on the deck’s references slide. Ids from search_library.',
    { deck, works: z.array(z.string().uuid()).max(10).optional(), references: z.array(z.string().uuid()).max(12).optional() },
    ({ deck: id, ...input }) => s.agents.addFromLibrary(id, input, who),
  );

  tool('restore_version', 'change', 'Bring back a version', 'Puts an earlier version of a deck back. The deck as it is now is kept as a version first.', { deck, version: z.string().min(1).max(100) }, (i) => s.agents.restore(i.deck, i.version, who));

  tool('set_stage', 'change', 'Set where a pitch stands', 'draft, sent, won or lost.', { deck, stage: z.enum(['draft', 'sent', 'won', 'lost']) }, (i) => s.decks.setStage(i.deck, i.stage));

  tool(
    'create_share_link',
    'add',
    'Make a link for the client',
    'A public link that shows the deck to anyone who has it, without signing in, and counts their views. Ask the person before you make one. A draft becomes "sent".',
    { deck, label: z.string().max(80).optional().describe('Who it is for') },
    async (i) => {
      const link = await s.share.create(i.deck, i.label, who.actor);
      return { link: `${webUrl()}/p/${link.token}`, for: link.label };
    },
    true,
  );

  return server;
}
