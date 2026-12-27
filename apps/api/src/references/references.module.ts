import { Body, Controller, Delete, Get, Module, Param, Patch, Post, Put, Query } from '@nestjs/common';
import type { NewReferenceInput, ReferencePatch, SectionBox } from '@pm-deck/shared';
import { Actor, type ActorRef } from '../common/actor';
import { AiModule } from '../ai/ai.module';
import { ActivityModule } from '../activity/activity.module';
import { ReferencesService } from './references.service';
import { ScreenshotService } from './screenshot.service';

@Controller('references')
export class ReferencesController {
  constructor(private readonly refs: ReferencesService) {}

  @Get()
  list(
    @Query('q') q?: string,
    @Query('siteType') siteType?: string,
    @Query('section') section?: string,
    @Query('service') service?: string,
    @Query('industry') industry?: string,
    @Query('minRating') minRating?: string,
  ) {
    return this.refs.list({ q, siteType, section, service, industry, minRating: Number(minRating) || undefined });
  }

  @Get('facets')
  facets() {
    return this.refs.facets();
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.refs.get(id);
  }

  @Post()
  create(@Body() body: NewReferenceInput, @Actor() actor: ActorRef) {
    return this.refs.create(body, actor);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: ReferencePatch, @Actor() actor: ActorRef) {
    return this.refs.update(id, body ?? {}, actor);
  }

  @Put(':id/section')
  setSection(@Param('id') id: string, @Body() body: { index?: number; box?: SectionBox }) {
    return this.refs.setSection(id, body);
  }

  /** Use an uploaded picture instead of the screenshot crop: `{ dataUrl }`. */
  @Put(':id/image')
  setImage(@Param('id') id: string, @Body() body: { dataUrl?: unknown }) {
    return this.refs.setImage(id, body?.dataUrl);
  }

  /** Back to the automatic picture. */
  @Delete(':id/image')
  resetImage(@Param('id') id: string) {
    return this.refs.resetImage(id);
  }

  @Post(':id/recapture')
  recapture(@Param('id') id: string) {
    return this.refs.recapture(id);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.refs.remove(id);
  }
}

@Module({
  imports: [AiModule, ActivityModule],
  controllers: [ReferencesController],
  providers: [ReferencesService, ScreenshotService],
  exports: [ReferencesService, ScreenshotService],
})
export class ReferencesModule {}
