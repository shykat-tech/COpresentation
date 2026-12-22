import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  BudgetSuggestion,
  BRIEF_FILE_BYTES,
  BRIEF_FILE_TEXT_MAX,
  BRIEF_FILES_MAX,
  BriefFile,
  briefFilesText,
  applyTemplateDesign,
  TemplateDesign,
  BuilderInput,
  BuildJob,
  ClientResearch,
  Content,
  ContentNode,
  Deck,
  applyRegenLook,
  GENERATED_SLIDE_IDS,
  hasRegenLook,
  REGEN_TONES,
  RegeneratePrefs,
  JobStep,
  RELATIONSHIP_PRESETS,
  ReferenceItem,
  refContent,
  ResearchDepth,
  sampleDeck,
  applyTemplate,
  withLibraryClients,
  ServiceLine,
  SiteInspection,
  Slide,
} from '@pm-deck/shared';
import { AiService } from '../ai/ai.service';
import { DecksService, newDeckId } from '../decks/decks.service';
import { LogosService } from '../logos/logos.module';
import { ReferencesService } from '../references/references.service';
import { PageRead, ScreenshotService } from '../references/screenshot.service';
import { FillRules, mergeView, toView } from './fill';
import type { ActorRef } from '../common/actor';
import { claudeError } from '../ai/claude-errors';
import { briefSource } from './brief-files';

const DEPTH: Record<ResearchDepth, { searches: number; label: string; effort: 'medium' | 'high' }> = {
  quick: { searches: 0, label: 'Quick', effort: 'medium' },
  focused: { searches: 5, label: 'Focused', effort: 'medium' },
  deep: { searches: 15, label: 'Deep', effort: 'high' },
};

const VOICE = `COdesign is a Dhaka-based design and technology studio (strategy, UX/UI, engineering).
Its pitch decks are calm, confident and easy to read: short sentences, plain words, no hype, no emoji, no markdown.`;

/** Client-specific slides Claude writes; every other template slide is COdesign's own and kept. */
const SLIDE_SPECS: { id: string; guide: string; rules?: FillRules }[] = [
  {
    id: 's-cover',
    guide:
      'eyebrow: "<Client> × COdesign". title: the promise of the project in 3–7 words, Title Case. subtitle: the project type, e.g. "Corporate Website Design & Development".',
  },
  {
    id: 's-about',
    rules: { only: ['custom'] },
    guide: 'custom.title: "Why COdesign for <Client>". custom.body: 1–2 sentences on why COdesign fits this client.',
  },
  {
    id: 's-div-1',
    rules: { only: ['desc'] },
    guide: 'desc: one short line on what this section covers for this client.',
  },
  {
    id: 's-brief',
    guide:
      'The objective and the 3 most important audiences. For each audience: what they ask, the pages they land on, what we want them to do.',
  },
  {
    id: 's-tone',
    guide:
      'Two voice options for the new website, each with a sample line. note: a line on the tagline or messaging work.',
  },
  {
    id: 's-build',
    guide:
      'Our recommendation. Keep the three options (static, immersive, e-commerce or another type that fits better) and set chosen=true on exactly one: the one we recommend.',
  },
  {
    id: 's-div-3',
    rules: { only: ['desc'] },
    guide: 'desc: one short line, e.g. "Work we think fits <Client>, section by section".',
  },
  {
    id: 's-sitemap',
    guide: 'The proposed sitemap: 4–6 top-level sections, each with 2–5 child pages, specific to this client.',
  },
  {
    id: 's-tech',
    guide:
      'The tech stack we recommend for this project, 4 items. Use proven tools; if the brief names a platform, respect it.',
  },
  {
    id: 's-budget',
    rules: { skip: ['cost', 'totalDays'] },
    guide:
      'Project phases and working days only, 4–8 rows. Never write prices or amounts anywhere: the PM fills in costs.',
  },
];

// Every slide the builder writes has a spec (and the web app knows the same ids).
for (const id of GENERATED_SLIDE_IDS) {
  if (!SLIDE_SPECS.some((s) => s.id === id)) throw new Error(`No slide spec for ${id}`);
}

const RESEARCH_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'summary',
    'businessLines',
    'audiences',
    'competitors',
    'websiteStrengths',
    'websiteIssues',
    'opportunities',
    'keyFacts',
  ],
  properties: {
    summary: { type: 'string' },
    businessLines: { type: 'array', items: { type: 'string' } },
    audiences: { type: 'array', items: { type: 'string' } },
    competitors: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'website', 'note'],
        properties: { name: { type: 'string' }, website: { type: 'string' }, note: { type: 'string' } },
      },
    },
    websiteStrengths: { type: 'array', items: { type: 'string' } },
    websiteIssues: { type: 'array', items: { type: 'string' } },
    opportunities: { type: 'array', items: { type: 'string' } },
    keyFacts: { type: 'array', items: { type: 'string' } },
  },
};

interface Strategy {
  title: string;
  projectType: string;
  positioning: string;
  keyMessages: string[];
  recommendation: string;
  audiences: string[];
  pages: string[];
}

const STRATEGY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'projectType', 'positioning', 'keyMessages', 'recommendation', 'audiences', 'pages'],
  properties: {
    title: { type: 'string', description: 'Deck title, e.g. "Doreen Group · Corporate Website"' },
    projectType: { type: 'string' },
    positioning: { type: 'string' },
    keyMessages: { type: 'array', items: { type: 'string' } },
    recommendation: { type: 'string' },
    audiences: { type: 'array', items: { type: 'string' } },
    pages: { type: 'array', items: { type: 'string' } },
  },
};

const JOB_TTL_MS = 2 * 60 * 60 * 1000;
const PARALLEL_SLIDES = 4;

@Injectable()
export class BuilderService {
  private readonly log = new Logger('Builder');
  private readonly jobs = new Map<string, BuildJob>();

  constructor(
    private readonly ai: AiService,
    private readonly shots: ScreenshotService,
    private readonly decks: DecksService,
    private readonly refs: ReferencesService,
    private readonly logos: LogosService,
  ) {}

  // ---------- jobs ----------

  getJob(id: string): BuildJob {
    const job = this.jobs.get(id);
    if (!job) throw new NotFoundException('This job is not running any more. Start it again.');
    return job;
  }

  private startJob(kind: BuildJob['kind'], steps: Omit<JobStep, 'status'>[], run: (job: BuildJob) => Promise<void>) {
    const now = Date.now();
    for (const [id, j] of this.jobs) if (now - Date.parse(j.startedAt) > JOB_TTL_MS) this.jobs.delete(id);
    const job: BuildJob = {
      id: randomUUID(),
      kind,
      status: 'running',
      steps: steps.map((s) => ({ ...s, status: 'waiting' })),
      startedAt: new Date().toISOString(),
    };
    this.jobs.set(job.id, job);
    run(job)
      .then(() => {
        job.status = 'done';
      })
      .catch((err: Error) => {
        this.log.warn(`${kind} job failed: ${err.message}`);
        job.status = 'failed';
        job.error = claudeError(err)?.message ?? (err.message || 'Something went wrong');
        for (const s of job.steps) if (s.status === 'running') s.status = 'failed';
      });
    return job;
  }

  private async step<T>(job: BuildJob, key: string, fn: () => Promise<T>): Promise<T> {
    const s = job.steps.find((x) => x.key === key)!;
    s.status = 'running';
    try {
      const out = await fn();
      if (s.status === 'running') s.status = 'done';
      return out;
    } catch (err) {
      s.status = 'failed';
      s.detail = (err as Error).message;
      throw err;
    }
  }

  private requireAi() {
    if (!this.ai.configured) {
      throw new BadRequestException('The deck builder needs the Claude API. Add ANTHROPIC_API_KEY to apps/api/.env.');
    }
  }

  // ---------- website ----------

  async inspect(website: string): Promise<SiteInspection> {
    const page = await this.readPage(website);
    return { title: page.title, description: page.description, brandColor: page.brandColor, logoUrl: page.logoUrl };
  }

  // ---------- research ----------

  startResearch(input: { client: BuilderInput['client']; depth: ResearchDepth; context?: unknown }): BuildJob {
    this.requireAi();
    const client = cleanClient(input?.client);
    // The PM's own notes: what to look into, what they already know. Guides the search and the summary.
    const context = typeof input?.context === 'string' ? input.context.replace(/\r/g, '').trim().slice(0, 2000) : '';
    const asked = context
      ? `\n\n## From the project manager (follow it: what to look into, what they already know)\n${context}`
      : '';
    const depth: ResearchDepth = DEPTH[input?.depth] ? input.depth : 'quick';
    const steps = [
      { key: 'site', label: client.website ? 'Reading the client’s website' : 'No website given' },
      ...(DEPTH[depth].searches
        ? [{ key: 'search', label: depth === 'deep' ? 'Searching the web in depth' : 'Searching the web' }]
        : []),
      { key: 'summary', label: 'Writing the research summary' },
    ];
    return this.startJob('research', steps, async (job) => {
      let pages: PageRead[] = [];
      if (client.website) {
        pages = await this.step(job, 'site', () => this.readSite(client.website!));
      } else {
        job.steps[0].status = 'skipped';
      }
      const siteText = pages
        .map((p) => `### ${p.url}\nTitle: ${p.title}\nDescription: ${p.description}\n\n${p.text}`)
        .join('\n\n');

      let notes = '';
      let sources: ClientResearch['sources'] = pages.map((p) => ({ title: p.title || p.url, url: p.url }));
      if (DEPTH[depth].searches) {
        const out = await this.step(job, 'search', () =>
          this.ai.research({
            system: `${VOICE}
You research a prospective client so a project manager can pitch them a website, app or design project.
Search the web for the company: what it does, its businesses, size and history, recent news, its audiences, and its main competitors and their websites.${
              depth === 'deep'
                ? '\nAlso look at 2–3 competitors’ websites and at trends in this industry and market that matter for a new website.'
                : ''
            }
Write plain research notes. Only state what your sources support; say when something is uncertain.`,
            content: `Client: ${client.name}\nIndustry: ${client.industry || 'unknown'}\nWebsite: ${client.website || 'unknown'}${asked}\n\n${
              siteText ? `Text from their website:\n${siteText}` : ''
            }`,
            maxSearches: DEPTH[depth].searches,
            effort: DEPTH[depth].effort,
          }),
        );
        notes = out.notes;
        sources = dedupeSources([...sources, ...out.sources]);
      }

      const research = await this.step(job, 'summary', () =>
        this.ai.json<Omit<ClientResearch, 'depth' | 'sources' | 'createdAt'>>({
          system: `${VOICE}
Turn the material below into a structured research summary for the PM. Be factual and specific; leave a list empty rather than guess.
websiteIssues and opportunities are about the client's current website and digital presence. competitors.website may be "".`,
          content: `Client: ${client.name}\nIndustry: ${client.industry || 'unknown'}\nWebsite: ${client.website || 'none'}${asked}\n\n${
            siteText ? `## Their website\n${siteText}\n\n` : ''
          }${notes ? `## Research notes\n${notes}` : ''}${!siteText && !notes ? 'No website text or research is available; use only the name and industry.' : ''}`,
          schema: RESEARCH_SCHEMA,
          effort: 'medium',
        }),
      );
      job.research = {
        ...research,
        depth,
        ...(context ? { context } : {}),
        sources: sources.slice(0, 30),
        createdAt: new Date().toISOString(),
      };
    });
  }

  /** Read a page; a bare domain that doesn't resolve is retried with "www.". */
  private async readPage(website: string): Promise<PageRead> {
    const url = new URL(normalizeUrl(website));
    try {
      return await this.shots.read(url.toString());
    } catch (err) {
      if (url.hostname.startsWith('www.') || !(err instanceof BadRequestException)) throw err;
      url.hostname = `www.${url.hostname}`;
      return this.shots.read(url.toString());
    }
  }

  /** The home page plus its "about" page when it links to one. */
  private async readSite(website: string): Promise<PageRead[]> {
    const home = await this.readPage(website);
    const pages = [home];
    if (home.aboutUrl) {
      try {
        pages.push(await this.shots.read(home.aboutUrl));
      } catch (err) {
        this.log.warn(`Could not read about page ${home.aboutUrl}: ${(err as Error).message}`);
      }
    }
    return pages;
  }

  // ---------- generation ----------

  /**
   * Suggested budget rows for a deck, priced from COdesign's reference rate card (the sample deck's budget).
   * Only runs when a PM asks for it; the result goes into the slide draft for them to review.
   */
  async suggestBudget(deckId: string, opts: { dayRate?: number; note?: string }): Promise<BudgetSuggestion> {
    const deck = await this.decks.get(deckId);
    const rateCard = sampleDeck.slides.find((s) => s.block === 'budget');
    const rateRows = ((rateCard?.content.rows as Content[] | undefined) ?? []).map((r) => {
      const v = (k: string) => String((r[k] as { value?: string } | undefined)?.value ?? '');
      return `- ${v('item')}: ${v('days')} days, ${v('cost')} BDT`;
    });
    const scope = deck.slides
      .filter(
        (s) =>
          !s.hidden &&
          ['brief', 'whatWeBuild', 'features', 'feature', 'sitemap', 'techStack', 'workflow', 'budget'].includes(
            s.block,
          ),
      )
      .map((s) => `### ${s.label}\n${slideText(s.content).slice(0, 2500)}`)
      .join('\n\n');
    const research = deck.research
      ? JSON.stringify({
          summary: deck.research.summary,
          businessLines: deck.research.businessLines,
          opportunities: deck.research.opportunities,
        })
      : '';
    const out = await this.ai.json<BudgetSuggestion>({
      system: `You estimate timelines and budgets for COdesign, a web, app and design agency in Bangladesh. Prices are in BDT, excluding VAT.
Price with COdesign's own rate card below (a past proposal): work out the day rate each kind of work implies and use the same rates.${
        opts.dayRate ? ` The PM set a blended day rate of ${opts.dayRate} BDT: use it for every row.` : ''
      }
Size the work to this project's scope. 5 to 9 rows, in delivery order. Days are working days. Costs are whole numbers.
In the note, state the main assumptions in one or two plain sentences.

## COdesign rate card (past proposal)
${rateRows.join('\n')}`,
      content: `## Client\n${deck.client.name} (${deck.client.industry || 'industry unknown'})${
        deck.brief ? `\n\n## Brief\n${deck.brief.slice(0, 6000)}` : ''
      }${research ? `\n\n## Research\n${research.slice(0, 4000)}` : ''}${scope ? `\n\n## Deck scope\n${scope}` : ''}${
        opts.note ? `\n\n## PM instructions\n${opts.note.slice(0, 1000)}` : ''
      }`,
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['rows', 'note'],
        properties: {
          rows: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['item', 'days', 'cost'],
              properties: { item: { type: 'string' }, days: { type: 'integer' }, cost: { type: 'integer' } },
            },
          },
          note: { type: 'string' },
        },
      },
      effort: 'medium',
      maxTokens: 8000,
    });
    const rows = (out.rows ?? [])
      .filter((r) => r.item?.trim() && r.days > 0 && r.cost >= 0)
      .slice(0, 12)
      .map((r) => ({ item: r.item.trim(), days: Math.round(r.days), cost: Math.round(r.cost) }));
    if (!rows.length) throw new BadRequestException('Claude did not return a usable budget. Try again.');
    return { rows, note: out.note ?? '' };
  }

  /** Read one file from the client (wizard → Brief) into what it tells us; the wizard keeps the answer with the brief. */
  async readBriefFile(buf: Buffer, name: string): Promise<BriefFile> {
    this.requireAi();
    if (buf.length > BRIEF_FILE_BYTES) throw new BadRequestException(`${name} is over ${BRIEF_FILE_BYTES / 1024 / 1024} MB`);
    const src = await briefSource(buf, name);
    const content: import('@anthropic-ai/sdk').default.Beta.BetaContentBlockParam[] =
      'block' in src
        ? [src.block]
        : [{ type: 'text', text: `<file name="${name.replace(/[<>"]/g, '')}">\n${src.text}\n</file>` }];
    content.push({ type: 'text', text: `The file is "${name}". Read it.` });
    const out = await this.ai.json<{ summary: string; text: string }>({
      system: `You read a file that a prospective client of COdesign (a digital agency: websites, apps, e-commerce, branding) sent us: often a requirements form or questionnaire we gave them and they filled in, or an RFP, brief, spreadsheet, slide deck or a photo of a paper form.
Write out everything it tells us about the client and the project, so a pitch deck can be written from it without the file:
- A filled-in form: each question with the client's answer, in their own words ("**Question** — answer"). Ticked boxes = their choices; say which. Leave out questions they left blank, unless the blank itself matters (e.g. no budget given).
- Anything else: its requirements, goals, audiences, pages and features asked for, content, integrations, deadlines, budget, competitors or sites they like, constraints and contacts' roles, as short markdown sections.
Keep facts, numbers, dates and names exactly as written. Don't add advice, sums or anything the file doesn't say, and don't list what it leaves out. If parts can't be read, say so.
summary = what the file is, at most 10 words, e.g. "Website requirements form, filled in by marketing".`,
      content,
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['summary', 'text'],
        properties: { summary: { type: 'string' }, text: { type: 'string' } },
      },
      effort: 'low',
      maxTokens: 12000,
    });
    const text = String(out?.text ?? '').trim();
    if (!text) throw new BadRequestException(`Claude found nothing to use in ${name}`);
    return {
      id: randomUUID(),
      name,
      kind: src.kind,
      size: buf.length,
      summary: String(out.summary ?? '').trim().slice(0, 200),
      text: text.slice(0, BRIEF_FILE_TEXT_MAX),
    };
  }

  startGenerate(body: { input: BuilderInput; research?: ClientResearch | null }, actor: ActorRef): BuildJob {
    this.requireAi();
    const input = cleanInput(body?.input);
    const aiDesign = input.design === 'ai';
    const research = body?.research ?? undefined;
    const template = templateDeck(input, actor);
    const specs = SLIDE_SPECS.filter((s) => template.slides.some((sl) => sl.id === s.id));
    const steps = [
      { key: 'strategy', label: 'Planning the pitch' },
      ...(aiDesign ? [{ key: 'design', label: 'Designing the look' }] : []),
      ...specs.map((s) => ({ key: s.id, label: template.slides.find((sl) => sl.id === s.id)!.label })),
      { key: 'refs', label: 'Picking references from the library' },
      { key: 'save', label: 'Saving the deck' },
    ];

    return this.startJob('generate', steps, async (job) => {
      const context = buildContext(input, research);
      const strategy = await this.step(job, 'strategy', () =>
        this.ai.json<Strategy>({
          system: `${VOICE}
You plan a pitch deck for a prospective client: the project, our positioning and what we recommend building.
Use the brief first, then the research. Don't invent facts about the client. Never mention prices or amounts.`,
          content: [
            { type: 'text', text: context },
            { type: 'text', text: 'Plan the pitch.' },
          ],
          schema: STRATEGY_SCHEMA,
          effort: 'high',
        }),
      );
      const strategyText = `## Pitch plan\n${JSON.stringify(strategy, null, 2)}`;

      // No template: Claude designs the look for this client, while the slides are written.
      const design: Promise<TemplateDesign | null> = aiDesign
        ? this.step(job, 'design', () => this.ai.templateDesign({ prompt: designPrompt(input, strategy, research) })).catch(() => {
            const s = job.steps.find((x) => x.key === 'design')!;
            s.detail = `The house look is used instead: ${s.detail ?? 'the design failed'}`;
            return null;
          })
        : Promise.resolve(null);

      const slides = new Map(template.slides.map((s) => [s.id, s]));
      await runLimited(specs, PARALLEL_SLIDES, (spec) =>
        this.step(job, spec.id, async () => {
          const slide = slides.get(spec.id)!;
          try {
            slides.set(spec.id, await this.writeSlide(slide, spec, input, context, strategyText));
          } catch (err) {
            // Never leave another client's text in this deck: hide the slide instead.
            slides.set(spec.id, { ...slide, hidden: true });
            const s = job.steps.find((x) => x.key === spec.id)!;
            s.status = 'failed';
            s.detail = `Hidden in the deck: ${(err as Error).message}`;
          }
        }),
      );

      await this.step(job, 'refs', async () => {
        for (const id of ['s-refs-tech', 's-refs-design']) {
          const slide = slides.get(id);
          if (!slide) continue;
          slides.set(id, await this.fillReferences(slide, input));
        }
        // No references at all: hide the section divider too.
        const div = slides.get('s-div-3');
        if (div && ['s-refs-tech', 's-refs-design'].every((id) => slides.get(id)?.hidden)) {
          slides.set('s-div-3', { ...div, hidden: true });
        }
      });

      const deck = await this.step(job, 'save', async () => {
        let draft: Deck = {
          ...template,
          title: strategy.title?.trim() || `${input.client.name} · ${strategy.projectType || 'Proposal'}`,
          slides: template.slides.map((s) => slides.get(s.id) ?? s),
          research,
          brief:
            [
              input.brief,
              input.notes && `PM notes: ${input.notes}`,
              input.files?.length && `Files from the client:\n${briefFilesText(input.files, 20000)}`,
            ]
              .filter(Boolean)
              .join('\n\n') || undefined,
        };
        // The chosen template's design (the words above stay); the client's brand color stays the deck's.
        // A template deleted meanwhile: the house look, rather than losing the generated deck.
        const tpl = input.templateId ? await this.decks.getTemplate(input.templateId).catch(() => null) : null;
        if (tpl) draft = applyTemplate(draft, tpl);
        const look = await design;
        if (look) draft = applyTemplateDesign(draft, look);
        // Our clients from the logo library, the prospect's industry first (none in the library: the template's list).
        const library = await this.logos.list().catch(() => []);
        draft = withLibraryClients(draft, library, input.client.industry ?? '');
        return this.decks.create(draft, actor, 'builder');
      });
      job.deckId = deck.id;
    });
  }

  /**
   * Generate a deck again with the PM's preferences: keeps the current state as a version, rewrites the
   * client-specific slides (tone, instructions) when asked, applies the look, and saves the deck in place.
   */
  async startRegenerate(deckId: string, prefs: RegeneratePrefs, actor: ActorRef, admin: boolean): Promise<BuildJob> {
    if (prefs.rewrite) this.requireAi();
    if (!prefs.rewrite && !hasRegenLook(prefs)) throw new BadRequestException('Nothing to change: pick a preference first');
    const deck = await this.decks.get(deckId);
    const input: BuilderInput = {
      client: deck.client,
      relationship: deck.settings.relationship,
      services: deck.settings.services,
      brandColor: prefs.brandColor ?? deck.theme.brand.primary,
      brief: deck.brief ?? '',
      notes: '',
    };
    // A budget with the PM's prices in it is theirs: never rewrite it (that would clear the costs).
    const priced = (s: Slide) =>
      s.block === 'budget' &&
      ((s.content.rows as Content[] | undefined) ?? []).some((r) => {
        const v = String((r.cost as { value?: string } | undefined)?.value ?? '').trim();
        return v && v !== '—';
      });
    const specs = prefs.rewrite
      ? SLIDE_SPECS.filter((spec) => {
          const s = deck.slides.find((sl) => sl.id === spec.id);
          return s && !s.hidden && !priced(s);
        })
      : [];
    if (prefs.rewrite && !specs.length) {
      throw new BadRequestException('This deck has none of the generated slides left to rewrite.');
    }
    const look = hasRegenLook(prefs);
    const steps = [
      { key: 'version', label: 'Keeping the current version' },
      ...(specs.length ? [{ key: 'strategy', label: 'Planning the new draft' }] : []),
      ...specs.map((s) => ({ key: s.id, label: deck.slides.find((sl) => sl.id === s.id)!.label })),
      ...(look ? [{ key: 'look', label: 'Applying colors and style' }] : []),
      { key: 'save', label: 'Saving the deck' },
    ];
    const tone = REGEN_TONES.find((t) => t.id === prefs.tone);
    const wishes =
      [tone && `Tone of voice: ${tone.prompt}`, prefs.instructions && `Instructions: ${prefs.instructions}`]
        .filter(Boolean)
        .join('\n') || 'No particular wishes: write a fresh, better version.';

    return this.startJob('regenerate', steps, async (job) => {
      job.deckId = deckId;
      await this.step(job, 'version', () => this.decks.saveVersion(deckId, 'Before generating again', actor));

      const written = new Map<string, Content>();
      if (specs.length) {
        const context = buildContext(input, deck.research);
        const strategy = await this.step(job, 'strategy', () =>
          this.ai.json<Strategy>({
            system: `${VOICE}
You plan a new draft of a pitch deck for a prospective client: the project, our positioning and what we recommend building.
Use the brief first, then the research. Don't invent facts about the client. Never mention prices or amounts.

## PM's preferences for this draft
${wishes}`,
            content: [
              { type: 'text', text: context },
              { type: 'text', text: 'Plan the pitch.' },
            ],
            schema: STRATEGY_SCHEMA,
            effort: 'high',
          }),
        );
        const strategyText = `## Pitch plan\n${JSON.stringify(strategy, null, 2)}`;
        await runLimited(specs, PARALLEL_SLIDES, (spec) =>
          this.step(job, spec.id, async () => {
            const slide = deck.slides.find((s) => s.id === spec.id)!;
            try {
              const out = await this.writeSlide(slide, spec, input, context, strategyText, wishes);
              written.set(spec.id, out.content);
            } catch (err) {
              const s = job.steps.find((x) => x.key === spec.id)!;
              s.status = 'failed';
              s.detail = `Kept as it was: ${(err as Error).message}`;
            }
          }),
        );
        if (!written.size) throw new BadRequestException('Claude could not rewrite any slide. Nothing was changed.');
      }

      // Start from the deck as it is now (a teammate may have saved meanwhile): only the rewritten texts and the look change.
      const latest = await this.decks.get(deckId);
      let next: Deck = {
        ...latest,
        slides: latest.slides.map((s) => (written.has(s.id) ? { ...s, content: written.get(s.id)! } : s)),
      };
      if (look) next = await this.step(job, 'look', async () => applyRegenLook(next, prefs));
      await this.step(job, 'save', () => this.decks.save(deckId, next, actor, admin));
    });
  }

  private async writeSlide(
    slide: Slide,
    spec: (typeof SLIDE_SPECS)[number],
    input: BuilderInput,
    context: string,
    strategyText: string,
    /** Generating again: the PM's tone and instructions; the example is this deck's current slide. */
    again?: string,
  ): Promise<Slide> {
    const fill = toView(slide.content, spec.rules);
    if (!fill) return slide;
    const ask = () =>
      this.ai.json<unknown>({
        system: again
          ? `${VOICE}
You rewrite one slide of a pitch deck. The PM didn't like the first draft and asked for a new version.
You get the slide as it is now: keep its structure and roughly its length per field (unless the PM asks for shorter or longer), but write it fresh, following the PM's preferences below.
If the current text names a different client, ignore its facts. Don't invent facts about the client; when unsure, stay general.
Never write prices or amounts. Plain text only.

## PM's preferences
${again}`
          : `${VOICE}
You write one slide of a pitch deck. You get an example of the same slide from a deck for a DIFFERENT client:
match its structure, length per field and tone, but write entirely new content for this client.
Never reuse the example's client name, facts or page names. Don't invent facts about the client; when unsure, stay general.
Never write prices or amounts. Plain text only.`,
        content: [
          // Same context for every slide, so it is cached after the first request.
          { type: 'text', text: `${context}\n\n${strategyText}`, cache_control: { type: 'ephemeral' } },
          {
            type: 'text',
            text: `Slide: ${slide.label} (${slide.block})
Instructions: ${spec.guide.replace(/<Client>/g, input.client.name)}

${again ? 'The slide now' : "Example from another client's deck"}:
${JSON.stringify(fill.view, null, 2)}`,
          },
        ],
        schema: fill.schema,
        effort: 'medium',
      });
    let answer: unknown;
    try {
      answer = await ask();
    } catch {
      answer = await ask(); // one retry
    }
    let content = mergeView(slide.content, answer, spec.rules) as Content;
    if (slide.block === 'budget') content = blankBudget(content);
    return { ...slide, content };
  }

  /** Top-rated library references for the client's industry: 3 primary, then secondary and tertiary. */
  private async fillReferences(slide: Slide, input: BuilderInput): Promise<Slide> {
    const service: ServiceLine = slide.service === 'design' ? 'design' : 'tech';
    const usable = (list: ReferenceItem[]) => list.filter((r) => r.shotStatus === 'ready' && r.sectionUrl);
    let items = input.client.industry ? usable(await this.refs.list({ industry: input.client.industry, service })) : [];
    if (items.length < 3) {
      const more = usable(await this.refs.list({ service })).filter((r) => !items.some((i) => i.id === r.id));
      items = [...items, ...more];
    }
    items.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.createdAt.localeCompare(a.createdAt));
    const picked = items.slice(0, 9);
    const refs: ContentNode[] = picked.map((item, i) =>
      refContent(item, i < 3 ? 'primary' : i < 6 ? 'secondary' : 'tertiary'),
    );
    const intro = slide.content.intro as Content | undefined;
    return {
      ...slide,
      hidden: picked.length === 0 ? true : slide.hidden,
      content: {
        ...slide.content,
        ...(intro
          ? {
              intro: {
                ...intro,
                value: `Picked from the COdesign reference library for ${input.client.name}.`,
              },
            }
          : {}),
        refs,
      },
    };
  }
}

// ---------- helpers ----------

function normalizeUrl(url: string): string {
  const u = url.trim();
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function cleanClient(raw: unknown): BuilderInput['client'] {
  const c = (raw ?? {}) as Record<string, unknown>;
  const name = str(c.name, 120);
  if (!name) throw new BadRequestException('Client name is required');
  const website = str(c.website, 500);
  const logo = str(c.logo, 1000);
  return {
    name,
    industry: str(c.industry, 80),
    ...(website ? { website: normalizeUrl(website) } : {}),
    ...(/^https:\/\//.test(logo) ? { logo } : {}),
  };
}

function cleanInput(raw: unknown): BuilderInput {
  const i = (raw ?? {}) as Record<string, unknown>;
  const relationship = ['new', 'existing', 'retainer'].includes(i.relationship as string)
    ? (i.relationship as BuilderInput['relationship'])
    : 'new';
  const services = (Array.isArray(i.services) ? i.services : []).filter(
    (s): s is ServiceLine => s === 'tech' || s === 'design',
  );
  const brandColor = /^#[0-9a-f]{6}$/i.test(String(i.brandColor ?? '')) ? String(i.brandColor) : undefined;
  return {
    client: cleanClient(i.client),
    relationship,
    services: services.length ? [...new Set(services)] : ['tech'],
    brandColor,
    brief: str(i.brief, 20000),
    notes: str(i.notes, 5000),
    templateId: typeof i.templateId === 'string' && /^[a-z0-9-]{1,80}$/i.test(i.templateId) ? i.templateId : undefined,
    design: i.design === 'ai' ? 'ai' : 'template',
    designHint: str(i.designHint, 1000) || undefined,
    files: cleanFiles(i.files),
  };
}

function cleanFiles(raw: unknown): BriefFile[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const files = raw
    .filter((f): f is Record<string, unknown> => !!f && typeof f === 'object' && typeof f.text === 'string' && !!f.text.trim())
    .slice(0, BRIEF_FILES_MAX)
    .map((f) => ({
      id: str(f.id, 80) || randomUUID(),
      name: str(f.name, 200) || 'file',
      kind: str(f.kind, 20),
      size: Math.max(0, Number(f.size) || 0),
      summary: str(f.summary, 200),
      text: str(f.text, BRIEF_FILE_TEXT_MAX),
    }));
  return files.length ? files : undefined;
}

/** What Claude designs from when the PM picked "no template": the client, the pitch and the PM's wishes. */
function designPrompt(input: BuilderInput, strategy: Strategy, research?: ClientResearch): string {
  return [
    `A pitch deck by COdesign (a digital agency) for ${input.client.name}${input.client.industry ? `, ${input.client.industry}` : ''}.`,
    strategy.projectType && `The project: ${strategy.projectType}. ${strategy.positioning ?? ''}`,
    research?.summary && `About the client: ${research.summary.slice(0, 600)}`,
    input.brandColor && `Their brand color is ${input.brandColor} (it stays the deck's brand color: design around it).`,
    input.designHint
      ? `What the project manager wants: ${input.designHint}`
      : 'Design a look that suits this client, their industry and their audience: distinctive and confident, never generic.',
  ]
    .filter(Boolean)
    .join('\n');
}

function templateDeck(input: BuilderInput, actor: ActorRef): Deck {
  const base = structuredClone(sampleDeck);
  return {
    ...base,
    id: newDeckId(input.client.name),
    title: input.client.name,
    client: input.client,
    createdBy: actor.name,
    createdById: actor.id ?? undefined,
    createdVia: 'web',
    updatedAt: new Date().toISOString(),
    theme: { ...base.theme, brand: { primary: input.brandColor ?? base.theme.brand.primary } },
    settings: {
      relationship: input.relationship,
      ...RELATIONSHIP_PRESETS[input.relationship],
      services: input.services,
    },
  };
}

function buildContext(input: BuilderInput, research?: ClientResearch): string {
  const parts = [
    `## Client\nName: ${input.client.name}\nIndustry: ${input.client.industry || 'unknown'}\nWebsite: ${
      input.client.website || 'none'
    }\nRelationship with COdesign: ${input.relationship}\nServices in this pitch: ${input.services.join(', ')}`,
  ];
  if (input.brief) parts.push(`## Brief from the client\n${input.brief}`);
  if (input.notes) parts.push(`## PM notes\n${input.notes}`);
  // Filled-in forms and requirement files: the client's own answers, as important as the brief.
  if (input.files?.length) parts.push(`## Files from the client (their own answers: use them like the brief)\n${briefFilesText(input.files)}`);
  if (research) {
    const { sources, createdAt, ...rest } = research;
    void sources;
    void createdAt;
    parts.push(`## Research\n${JSON.stringify(rest, null, 2)}`);
  }
  return parts.join('\n\n');
}

/** All text values in a slide, one per line, for AI context. */
function slideText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  if (Array.isArray(node)) return node.map(slideText).filter(Boolean).join('\n');
  const n = node as Record<string, unknown>;
  if (n.kind === 'text') return String(n.value ?? '');
  if (n.kind) return '';
  return Object.values(n).map(slideText).filter(Boolean).join('\n');
}

/** Costs are always left for the PM; working days are summed. */
function blankBudget(content: Content): Content {
  const rows = (Array.isArray(content.rows) ? content.rows : []) as Content[];
  const days = rows.reduce((sum, r) => {
    const v = Number(String((r.days as { value?: string } | undefined)?.value ?? '').replace(/[^\d.]/g, ''));
    return sum + (Number.isFinite(v) ? v : 0);
  }, 0);
  const text = (value: string): ContentNode => ({ kind: 'text', role: 'body', value });
  return {
    ...content,
    rows: rows.map((r) => ({ ...r, cost: text('—') })),
    totalDays: text(days ? String(days) : '—'),
  };
}

function dedupeSources(list: ClientResearch['sources']) {
  const seen = new Set<string>();
  return list.filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true)));
}

async function runLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(limit, queue.length) }, async () => {
      while (queue.length) await fn(queue.shift()!);
    }),
  );
}
