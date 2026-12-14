import { Module } from '@nestjs/common';
import { AssetsModule } from '../assets/assets.module';
import { ActivityModule } from '../activity/activity.module';
import { DecksController } from './decks.controller';
import { DecksService } from './decks.service';

@Module({
  imports: [AssetsModule, ActivityModule],
  controllers: [DecksController],
  providers: [DecksService],
  exports: [DecksService],
})
export class DecksModule {}
