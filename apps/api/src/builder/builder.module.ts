import { BadRequestException, Body, Controller, Get, Module, Param, Post } from '@nestjs/common';
import { cleanRegenPrefs, type BuilderInput, type ClientResearch, type ResearchDepth, type UserProfile } from '@pm-deck/shared';
import { CurrentUser } from '../auth/auth.module';
import { Actor, type ActorRef } from '../common/actor';
import { AiModule } from '../ai/ai.module';
import { DecksModule } from '../decks/decks.module';
import { ReferencesModule } from '../references/references.module';
import { BuilderService } from './builder.service';

@Controller('builder')
export class BuilderController {
  constructor(private readonly builder: BuilderService) {}

  /** Brand colour, logo and title from the client's website (a few seconds). */
  @Post('inspect')
  inspect(@Body() body: { website?: string }) {
    if (typeof body?.website !== 'string' || !body.website.trim()) throw new BadRequestException('website is required');
    return this.builder.inspect(body.website);
  }

  @Post('research')
  research(@Body() body: { client: BuilderInput['client']; depth: ResearchDepth }) {
    return this.builder.startResearch(body);
  }

  @Post('generate')
  generate(@Body() body: { input: BuilderInput; research?: ClientResearch | null }, @Actor() actor: ActorRef) {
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
    return this.builder.getJob(id);
  }
}

@Module({
  imports: [AiModule, DecksModule, ReferencesModule],
  controllers: [BuilderController],
  providers: [BuilderService],
})
export class BuilderModule {}
