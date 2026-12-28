import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Module,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { Request, Response } from 'express';
import type { UploadedSite } from '@pm-deck/shared';
import { Public } from '../auth/auth.module';
import { ReferencesModule } from '../references/references.module';
import { ScreenshotService } from '../references/screenshot.service';
import { SupabaseService } from '../supabase/supabase.service';
import { SitesService } from './sites.service';

/**
 * Served designs run in a sandbox even when opened on their own: no app origin, so their scripts can't read the
 * app's storage or call the API as the person signed in.
 */
const SANDBOX =
  'sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-pointer-lock allow-presentation allow-downloads';
/** The origin a design is served from inside the screenshot browser (answered from storage, never the network). */
const PREVIEW_ORIGIN = 'https://design.preview/';

@Controller('sites')
export class SitesController {
  constructor(
    private readonly sites: SitesService,
    private readonly shots: ScreenshotService,
    private readonly supabase: SupabaseService,
  ) {}

  /** Upload a design: the raw bytes of a .zip or an .html file (application/octet-stream), its name in X-File-Name. */
  @Post()
  upload(@Req() req: Request, @Headers('x-file-name') name?: string) {
    const body = req.body as unknown;
    if (!Buffer.isBuffer(body)) throw new BadRequestException('That file couldn’t be read. Try another one.');
    let file = 'design.zip';
    try {
      file = decodeURIComponent(name ?? '') || file;
    } catch {
      /* keep the default */
    }
    return this.sites.upload(body, file);
  }

  /** A still picture of a page, a Figma prototype or an uploaded design at a device's size: the slide's preview. */
  @Post('still')
  async still(@Body() body: { url?: string; site?: UploadedSite; width?: number; height?: number; settle?: number }) {
    const width = Math.round(Math.min(1920, Math.max(200, Number(body?.width) || 1440)));
    const height = Math.round(Math.min(1600, Math.max(200, Number(body?.height) || 900)));
    const settle = Math.min(8000, Math.max(0, Number(body?.settle) || 800));
    let image: Buffer;
    if (body?.site && typeof body.site.id === 'string' && typeof body.site.entry === 'string') {
      const site = body.site;
      image = await this.shots.still(site.entry.split('/').map(encodeURIComponent).join('/'), { width, height }, {
        own: PREVIEW_ORIGIN,
        serve: (file) => this.sites.get(site.id, file),
        settle,
      });
    } else if (typeof body?.url === 'string' && /^https?:\/\//i.test(body.url)) {
      image = await this.shots.still(body.url, { width, height }, { settle });
    } else {
      throw new BadRequestException('Give a link or an uploaded design');
    }
    if (!this.supabase.configured) return { url: `data:image/jpeg;base64,${image.toString('base64')}` };
    const path = await this.supabase.upload(`uploads/${randomUUID()}.jpg`, image, 'image/jpeg');
    return { url: this.supabase.publicUrl(path)! };
  }

  /** The design's files, for the slide's frame and "Open full screen": public (share links, the client file). */
  @Public()
  @Get(':id/{*path}')
  async serve(@Param('id') id: string, @Param('path') raw: string | string[] | undefined, @Req() req: Request, @Res() res: Response) {
    const rest = Array.isArray(raw) ? raw.join('/') : (raw ?? '');
    // "…/folder/" keeps its slash (its index.html), which the wildcard drops.
    const file = rest && req.path.endsWith('/') ? `${rest}/` : rest;
    try {
      const { body, type } = await this.sites.get(id, file);
      res.setHeader('Content-Type', type);
      res.setHeader('Content-Security-Policy', SANDBOX);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(body);
    } catch (err) {
      if (err instanceof NotFoundException) res.status(404).type('text/plain').send('Not found');
      else throw err;
    }
  }
}

@Module({
  imports: [ReferencesModule],
  controllers: [SitesController],
  providers: [SitesService],
  exports: [SitesService],
})
export class SitesModule {}
