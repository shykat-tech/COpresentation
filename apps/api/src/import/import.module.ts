import { BadRequestException, Controller, Headers, Module, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AiModule } from '../ai/ai.module';
import { AssetsModule } from '../assets/assets.module';
import { Actor, type ActorRef } from '../common/actor';
import { DecksModule } from '../decks/decks.module';
import { JobsModule } from '../jobs/jobs.module';
import { ReferencesModule } from '../references/references.module';
import { SitesModule } from '../sites/sites.module';
import { ImportService } from './import.service';

@Controller('imports')
export class ImportController {
  constructor(private readonly imports: ImportService) {}

  /**
   * A finished deck (.html, .zip, .pdf) as raw bytes, its name in X-File-Name → a job, polled at /builder/jobs/:id.
   * `?save=no`: the job carries the deck instead of saving it as a new one (the editor's "Replace the deck").
   */
  @Post()
  start(@Req() req: Request, @Actor() actor: ActorRef, @Headers('x-file-name') name?: string, @Query('save') save?: string) {
    const body = req.body as unknown;
    if (!Buffer.isBuffer(body) || !body.length) throw new BadRequestException('That file couldn’t be read. Try another one.');
    let file = '';
    try {
      file = decodeURIComponent(name ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 200);
    } catch {
      /* no name then */
    }
    return this.imports.start(body, file || 'Imported deck', actor, save !== 'no');
  }
}

@Module({
  imports: [AiModule, AssetsModule, DecksModule, JobsModule, ReferencesModule, SitesModule],
  controllers: [ImportController],
  providers: [ImportService],
  exports: [ImportService],
})
export class ImportModule {}
