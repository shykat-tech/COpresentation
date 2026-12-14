import { Module } from '@nestjs/common';
import { DecksModule } from './decks/decks.module';
import { AiModule } from './ai/ai.module';
import { SettingsModule } from './settings/settings.module';

@Module({
  imports: [DecksModule, AiModule, SettingsModule],
})
export class AppModule {}
