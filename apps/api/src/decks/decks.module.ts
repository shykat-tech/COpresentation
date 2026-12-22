import { Module } from '@nestjs/common';
import { AssetsModule } from '../assets/assets.module';
import { ActivityModule } from '../activity/activity.module';
import { LogosModule } from '../logos/logos.module';
import { DecksController } from './decks.controller';
import { DecksService } from './decks.service';
import { TemplatesController } from './templates.controller';

@Module({
  imports: [AssetsModule, ActivityModule, LogosModule],
  controllers: [DecksController, TemplatesController],
  providers: [DecksService],
  exports: [DecksService],
})
export class DecksModule {}
