import { BadRequestException, Body, Controller, Get, Headers, Module, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { applyTemplateDesign, cleanRegenPrefs, type BuilderInput, type ClientResearch, type ResearchDepth, type UserProfile } from '@pm-deck/shared';
import { CurrentUser } from '../auth/auth.module';
import { Actor, type ActorRef } from '../common/actor';
import { AiModule } from '../ai/ai.module';
import { DecksModule } from '../decks/decks.module';
import { DecksService } from '../decks/decks.service';
import { AiService } from '../ai/ai.service';
import { ReferencesModule } from '../references/references.module';
import { OptionsService } from '../options/options.module';
import { LogosModule } from '../logos/logos.module';
import { JobsModule, JobsService } from '../jobs/jobs.module';
import { BuilderService } from './builder.service';

@Controller('builder')
export class BuilderController {
  constructor(
    private readonly builder: BuilderService,
    private readonly options: OptionsService,
    private readonly jobs: JobsService,
  ) {}

  /** Brand colour, logo and title from the client's website (a few seconds). */
  @Post('inspect')
  inspect(@Body() body: { website?: string }) {
    if (typeof body?.website !== 'string' || !body.website.trim()) throw new BadRequestException('Add the client’s website first');
    return this.builder.inspect(body.website);
  }

  @Post('research')
  research(@Body() body: { client: BuilderInput['client']; depth: ResearchDepth; context?: unknown }, @Actor() actor: ActorRef) {
    void this.options.remember({ industry: body?.client?.industry }, actor);
    return this.builder.startResearch(body);
  }

  /** One file from the client (a filled-in form, RFP…): raw bytes, its name in X-File-Name. Claude reads it once. */
  @Post('files')
  readFile(@Req() req: Request, @Headers('x-file-name') name?: string) {
    const body = req.body as unknown;
    if (!Buffer.isBuffer(body) || !body.length) throw new BadRequestException('That file couldn’t be read. Try another one.');
    let file = 'file';
    try {
      file = decodeURIComponent(name ?? '').slice(0, 200) || file;
    } catch {
      /* keep the default */
    }
    return this.builder.readBriefFile(body, file);
  }

  @Post('generate')
  generate(@Body() body: { input: BuilderInput; research?: ClientResearch | null }, @Actor() actor: ActorRef) {
    void this.options.remember({ industry: body?.input?.client?.industry }, actor);
    return this.builder.startGenerate(body, actor);
  }

  /** Generate a deck again with the PM's preferences (tone, colors, style…); saved in place, old state kept as a version. */
  @Post('regenerate')
  regenerate(@Body() body: { deckId?: string; prefs?: unknown }, @Actor() actor: ActorRef, @CurrentUser() user: UserProfile) {
    if (typeof body?.deckId !== 'string' || !body.deckId) throw new BadRequestException('deckId is required');
    return this.builder.startRegenerate(body.deckId, cleanRegenPrefs(body.prefs), actor, user.role === 'admin');
  }

  /** AI-suggested budget rows for a deck (the PM reviews them before saving). */
  @Post('budget')
  budget(@Body() body: { deckId?: string; dayRate?: number; note?: string }) {
    if (typeof body?.deckId !== 'string' || !body.deckId) throw new BadRequestException('deckId is required');
    const dayRate = Number(body.dayRate);
    return this.builder.suggestBudget(body.deckId, {
      dayRate: Number.isFinite(dayRate) && dayRate > 0 ? dayRate : undefined,
      note: typeof body.note === 'string' ? body.note : undefined,
    });
  }

  @Get('jobs/:id')
  job(@Param('id') id: string) {
    return this.jobs.get(id);
  }
}

/** AI-built templates: a new template from a description (its look from Claude on a copy of a base template). */
@Controller('templates')
export class TemplateAiController {
  constructor(
    private readonly ai: AiService,
    private readonly decks: DecksService,
  ) {}

  @Post('ai')
  async create(@Body() body: { prompt?: unknown; from?: unknown; title?: unknown }, @Actor() actor: ActorRef) {
    if (!this.ai.configured) throw new BadRequestException('AI features are off: the server isn’t connected to Claude. An admin needs to add the API key (ANTHROPIC_API_KEY).');
    const prompt = typeof body?.prompt === 'string' ? body.prompt : '';
    const from = typeof body?.from === 'string' && /^[a-z0-9-]{1,80}$/i.test(body.from) ? body.from : undefined;
    const design = await this.ai.templateDesign({ prompt });
    const title = typeof body?.title === 'string' && body.title.trim() ? body.title : design.name;
    return this.decks.createTemplate({ from, title, description: design.description }, actor, (d) => applyTemplateDesign(d, design));
  }
}

@Module({
  imports: [AiModule, DecksModule, ReferencesModule, LogosModule, JobsModule],
  controllers: [BuilderController, TemplateAiController],
  providers: [BuilderService],
  exports: [BuilderService],
})
export class BuilderModule {}
