import 'reflect-metadata';
import 'dotenv/config';
import { json, raw } from 'express';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ClaudeErrorFilter } from './ai/claude-errors';

// One forgotten promise (a page closing while it is being photographed) must not take the API down for everyone.
process.on('unhandledRejection', (err) => console.error('[api] unhandled rejection:', err));

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // A deck file from a connected agent, whatever type it says it is (McpController.upload).
  app.use('/api/mcp/upload', raw({ type: () => true, limit: '28mb' }));
  // Image uploads arrive as base64 data URLs (and older decks still embed them).
  app.use(json({ limit: '25mb' }));
  // Uploaded HTML designs (a .zip or one .html) arrive as raw bytes (SitesController.upload).
  app.use('/api/sites', raw({ type: 'application/octet-stream', limit: '28mb' }));
  // Files from the client on the wizard's Brief step (BuilderController.readFile).
  app.use('/api/builder/files', raw({ type: 'application/octet-stream', limit: '21mb' }));
  // Finished decks to import: .html, .zip or .pdf (ImportController).
  app.use('/api/imports', raw({ type: 'application/octet-stream', limit: '28mb' }));
  app.enableCors({ origin: (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',') });
  app.setGlobalPrefix('api');
  // Claude API failures (no credits, bad key, overloaded…) answer in plain words, not "Internal server error".
  app.useGlobalFilters(new ClaudeErrorFilter());
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  console.log(`COpresentation API on http://localhost:${port}/api`);
}
bootstrap();
