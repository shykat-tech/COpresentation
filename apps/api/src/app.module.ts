import { Module } from '@nestjs/common';
import { SupabaseModule } from './supabase/supabase.service';
import { DecksModule } from './decks/decks.module';
import { AiModule } from './ai/ai.module';
import { SettingsModule } from './settings/settings.module';
import { AssetsModule } from './assets/assets.module';
import { ActivityModule } from './activity/activity.module';
import { ReferencesModule } from './references/references.module';
import { BuilderModule } from './builder/builder.module';
import { WorksModule } from './works/works.module';

@Module({
  imports: [SupabaseModule, DecksModule, AiModule, SettingsModule, AssetsModule, ActivityModule, ReferencesModule, BuilderModule, WorksModule],
})
export class AppModule {}
