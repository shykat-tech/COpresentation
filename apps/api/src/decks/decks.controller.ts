import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common';
import type { Deck } from '@pm-deck/shared';
import { Actor } from '../common/actor';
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
  save(@Param('id') id: string, @Body() deck: Deck, @Actor() actor: string) {
    return this.decks.save(id, deck, actor);
  }

  @Post(':id/duplicate')
  duplicate(@Param('id') id: string, @Actor() actor: string) {
    return this.decks.duplicate(id, actor);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Actor() actor: string) {
    return this.decks.remove(id, actor);
  }

  @Post(':id/reset')
  reset(@Param('id') id: string) {
    return this.decks.reset(id);
  }
}
