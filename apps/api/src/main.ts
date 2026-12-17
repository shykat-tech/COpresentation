import 'reflect-metadata';
import 'dotenv/config';
import { json } from 'express';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ClaudeErrorFilter } from './ai/claude-errors';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // Image uploads arrive as base64 data URLs (and older decks still embed them).
  app.use(json({ limit: '25mb' }));
  app.enableCors({ origin: (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',') });
  app.setGlobalPrefix('api');
  // Claude API failures (no credits, bad key, overloaded…) answer in plain words, not "Internal server error".
  app.useGlobalFilters(new ClaudeErrorFilter());
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  console.log(`COpresentation API on http://localhost:${port}/api`);
}
bootstrap();
