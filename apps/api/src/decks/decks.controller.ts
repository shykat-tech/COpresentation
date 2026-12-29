import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common';
import type { Deck, UserProfile } from '@pm-deck/shared';
import { CurrentUser } from '../auth/auth.module';
import { Actor, type ActorRef } from '../common/actor';
import { DecksService } from './decks.service';

@Controller('decks')
export class DecksController {
  constructor(private readonly decks: DecksService) {}

  @Get()
  list() {
    return this.decks.list();
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.decks.get(id);
  }

  @Put(':id')
  save(@Param('id') id: string, @Body() deck: Deck, @Actor() actor: ActorRef, @CurrentUser() user: UserProfile) {
    return this.decks.save(id, deck, actor, user.role === 'admin');
  }

  @Put(':id/stage')
  setStage(@Param('id') id: string, @Body() body: { stage?: unknown }) {
    return this.decks.setStage(id, body?.stage);
  }

  @Post(':id/duplicate')
  duplicate(@Param('id') id: string, @Actor() actor: ActorRef) {
    return this.decks.duplicate(id, actor);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Actor() actor: ActorRef, @CurrentUser() user: UserProfile) {
    return this.decks.remove(id, actor, user.role === 'admin');
  }

  @Get(':id/versions')
  versions(@Param('id') id: string) {
    return this.decks.listVersions(id);
  }

  @Post(':id/versions')
  saveVersion(@Param('id') id: string, @Body() body: { name?: unknown }, @Actor() actor: ActorRef) {
    return this.decks.saveVersion(id, typeof body?.name === 'string' ? body.name : '', actor);
  }

  @Get(':id/versions/:versionId')
  version(@Param('id') id: string, @Param('versionId') versionId: string) {
    return this.decks.getVersion(id, versionId);
  }

  @Post(':id/versions/:versionId/restore')
  restore(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Actor() actor: ActorRef,
    @CurrentUser() user: UserProfile,
  ) {
    return this.decks.restoreVersion(id, versionId, actor, user.role === 'admin');
  }

  @Post(':id/reset')
  reset(@Param('id') id: string) {
    return this.decks.reset(id);
  }
}
