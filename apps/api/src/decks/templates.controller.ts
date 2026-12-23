import { BadRequestException, Body, Controller, Get, Param, Post } from '@nestjs/common';
import { MinRole } from '../auth/auth.module';
import { Actor, type ActorRef } from '../common/actor';
import { DecksService } from './decks.service';

/**
 * Deck templates. A template is a deck with `template` set: it opens, saves, versions and is deleted through
 * /decks/:id like any deck (DecksService checks who may change it); these routes list, create and mark them.
 */
@Controller('templates')
export class TemplatesController {
  constructor(private readonly decks: DecksService) {}

  @Get()
  list() {
    return this.decks.listTemplates();
  }

  /** Starter templates an admin removed. */
  @Get('removed')
  @MinRole('admin')
  removed() {
    return this.decks.listTemplates(true);
  }

  @Post(':id/restore')
  @MinRole('admin')
  restore(@Param('id') id: string) {
    return this.decks.restoreTemplate(id);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.decks.getTemplate(id);
  }

  /** A new template: a copy of a template or of a deck (`from`), or of the house template. */
  @Post()
  create(@Body() body: { from?: unknown; title?: unknown; description?: unknown }, @Actor() actor: ActorRef) {
    return this.decks.createTemplate(body ?? {}, actor);
  }

  /** Mark as a COdesign template (everyone uses it, only admins change it), or take the mark off. */
  @Post(':id/official')
  @MinRole('admin')
  official(@Param('id') id: string, @Body() body: { official?: unknown }) {
    if (typeof body?.official !== 'boolean') throw new BadRequestException('official must be true or false');
    return this.decks.setTemplateOfficial(id, body.official);
  }
}
