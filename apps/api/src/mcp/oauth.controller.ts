import { Body, Controller, Delete, Get, HttpCode, Logger, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { UserProfile } from '@pm-deck/shared';
import { CurrentUser, MinRole, Public } from '../auth/auth.module';
import { ConnectionsService, OAuthError } from './connections.service';
import { mcpUrl } from './urls';

/** Signing agents in: OAuth 2.1 with PKCE. The person's yes is given on the web app's page /connect. */
@Controller('oauth')
export class OAuthController {
  private readonly log = new Logger('Agents');
  constructor(private readonly connections: ConnectionsService) {}

  private async reply(res: Response, status: number, run: () => unknown) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      res.status(status).json(await run());
    } catch (err) {
      if (err instanceof OAuthError) return void res.status(err.status).json({ error: err.code, error_description: err.message });
      this.log.error((err as Error).message);
      res.status(503).json({ error: 'temporarily_unavailable', error_description: 'Try again in a moment' });
    }
  }

  @Post('register')
  @Public()
  register(@Body() body: unknown, @Res() res: Response) {
    return this.reply(res, 201, () => this.connections.register(body));
  }

  @Post('token')
  @Public()
  token(@Body() body: unknown, @Res() res: Response) {
    return this.reply(res, 200, () => this.connections.token(body));
  }

  @Post('revoke')
  @Public()
  revoke(@Body() body: { token?: unknown }, @Res() res: Response) {
    return this.reply(res, 200, async () => (await this.connections.revoke(body?.token), {}));
  }

  /** Who is asking, for the page /connect. */
  @Get('request')
  request(@Query() query: Record<string, unknown>) {
    return this.connections.describe(query);
  }

  /** The signed-in person's yes or no. */
  @Post('answer')
  @HttpCode(200)
  @MinRole('viewer')
  answer(@Body() body: { request?: Record<string, unknown>; allow?: unknown }, @CurrentUser() user: UserProfile) {
    return { redirect: this.connections.answer(body?.request ?? {}, body?.allow === true, user) };
  }
}

/** The page /agents: a person's connected agents and keys. */
@Controller('agents')
export class AgentsController {
  constructor(private readonly connections: ConnectionsService) {}

  @Get()
  async list(@CurrentUser() user: UserProfile) {
    return { url: mcpUrl(), mine: await this.connections.mine(user) };
  }

  @Get('others')
  @MinRole('admin')
  others(@CurrentUser() user: UserProfile) {
    return this.connections.others(user);
  }

  @Post('keys')
  @MinRole('viewer')
  createKey(@Body() body: { name?: unknown }, @CurrentUser() user: UserProfile) {
    return this.connections.createKey(user, body?.name);
  }

  @Delete(':id')
  @MinRole('viewer')
  remove(@Param('id') id: string, @CurrentUser() user: UserProfile) {
    return this.connections.disconnect(id, user);
  }
}
