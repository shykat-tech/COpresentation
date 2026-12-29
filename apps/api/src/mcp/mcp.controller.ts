import { All, Controller, Logger, Param, Post, Req, Res } from '@nestjs/common';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Request, Response } from 'express';
import { isLocalHost } from '@pm-deck/shared';
import { Public } from '../auth/auth.module';
import { BuilderService } from '../builder/builder.service';
import { BrandKitsService, ShareService } from '../collab/collab.module';
import { DecksService } from '../decks/decks.service';
import { JobsService } from '../jobs/jobs.module';
import { LogosService } from '../logos/logos.module';
import { MockupsService } from '../mockups/mockups.module';
import { ReferencesService } from '../references/references.service';
import { WorksService } from '../works/works.module';
import { AgentService, whoIs } from './agent.service';
import { ConnectionsService } from './connections.service';
import { serverFor, type ToolServices } from './tools';
import { webUrl } from './urls';

const rpcError = (message: string) => ({ jsonrpc: '2.0', error: { code: -32000, message }, id: null });

/** A page of another site can't use somebody's connection from their browser; agents outside a browser send no web origin. */
function goodOrigin(origin: string | undefined): boolean {
  if (!origin || !/^https?:/i.test(origin)) return true;
  try {
    const u = new URL(origin);
    return u.origin === new URL(webUrl()).origin || isLocalHost(u.hostname) || /(^|\.)(claude\.ai|claude\.com)$/.test(u.hostname);
  } catch {
    return false;
  }
}

/**
 * The MCP server (Streamable HTTP, without sessions: every request stands on its own, so a deploy interrupts nobody).
 * Public to the app's guard: the token here is an agent's, never the web app's sign-in, and it opens nothing but this.
 */
@Controller('mcp')
export class McpController {
  private readonly log = new Logger('Agents');
  private readonly services: ToolServices;

  constructor(
    private readonly connections: ConnectionsService,
    private readonly agents: AgentService,
    decks: DecksService,
    builder: BuilderService,
    jobs: JobsService,
    refs: ReferencesService,
    works: WorksService,
    logos: LogosService,
    mockups: MockupsService,
    kits: BrandKitsService,
    share: ShareService,
  ) {
    this.services = { agents, decks, builder, jobs, refs, works, logos, mockups, kits, share };
  }

  @All()
  @Public()
  async handle(@Req() req: Request, @Res() res: Response) {
    if (!goodOrigin(req.header('origin'))) return void res.status(403).json(rpcError('This website may not use COpresentation'));
    let found: Awaited<ReturnType<ConnectionsService['userFor']>>;
    try {
      found = await this.connections.userFor(req.header('authorization'));
    } catch {
      return void res.status(503).json(rpcError('COpresentation can’t check the connection just now. Try again in a moment.'));
    }
    if (!found) {
      const wrong = req.header('authorization') ? 'error="invalid_token", ' : '';
      res.setHeader('WWW-Authenticate', `Bearer ${wrong}resource_metadata="${webUrl()}/.well-known/oauth-protected-resource/api/mcp"`);
      return void res.status(401).json(rpcError('Connect to COpresentation first'));
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return void res.status(405).json(rpcError('Use POST'));
    }
    const server = serverFor(whoIs(found.user, found.agent, found.connectionId), this.services);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      this.log.error((err as Error).stack ?? String(err));
      if (!res.headersSent) res.status(500).json(rpcError('Something went wrong on our side'));
    }
  }

  /** The one-time address from get_upload_link: the file as the raw body. */
  @Post('upload/:token')
  @Public()
  upload(@Param('token') token: string, @Req() req: Request) {
    return this.agents.upload(token, req.body);
  }
}
