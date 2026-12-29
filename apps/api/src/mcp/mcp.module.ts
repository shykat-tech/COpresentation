import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BuilderModule } from '../builder/builder.module';
import { CollabModule } from '../collab/collab.module';
import { DecksModule } from '../decks/decks.module';
import { ImportModule } from '../import/import.module';
import { JobsModule } from '../jobs/jobs.module';
import { LogosModule } from '../logos/logos.module';
import { MockupsModule } from '../mockups/mockups.module';
import { ReferencesModule } from '../references/references.module';
import { WorksModule } from '../works/works.module';
import { AgentService } from './agent.service';
import { ConnectionsService } from './connections.service';
import { McpController } from './mcp.controller';
import { AgentsController, OAuthController } from './oauth.controller';

/** Claude and other agents: they connect over MCP, sign in as a person and work with that person's rights. */
@Module({
  imports: [AuthModule, BuilderModule, CollabModule, DecksModule, ImportModule, JobsModule, LogosModule, MockupsModule, ReferencesModule, WorksModule],
  controllers: [McpController, OAuthController, AgentsController],
  providers: [AgentService, ConnectionsService],
})
export class McpModule {}
