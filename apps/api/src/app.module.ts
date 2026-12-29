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
import { MockupsModule } from './mockups/mockups.module';
import { AuthModule } from './auth/auth.module';
import { CollabModule } from './collab/collab.module';
import { SitesModule } from './sites/sites.module';
import { LogosModule } from './logos/logos.module';
import { OptionsModule } from './options/options.module';
import { ImportModule } from './import/import.module';
import { McpModule } from './mcp/mcp.module';

@Module({
  imports: [
    SupabaseModule,
    AuthModule,
    DecksModule,
    AiModule,
    SettingsModule,
    AssetsModule,
    ActivityModule,
    ReferencesModule,
    BuilderModule,
    WorksModule,
    MockupsModule,
    CollabModule,
    SitesModule,
    LogosModule,
    OptionsModule,
    ImportModule,
    McpModule,
  ],
})
export class AppModule {}
