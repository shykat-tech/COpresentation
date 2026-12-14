import { BadRequestException, Body, Controller, Get, Module, Param, Post } from '@nestjs/common';
import type { BuilderInput, ClientResearch, ResearchDepth } from '@pm-deck/shared';
import { Actor } from '../common/actor';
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
  generate(@Body() body: { input: BuilderInput; research?: ClientResearch | null }, @Actor() actor: string) {
    return this.builder.startGenerate(body, actor);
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
