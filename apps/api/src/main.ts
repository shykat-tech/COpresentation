import 'reflect-metadata';
import 'dotenv/config';
import { json } from 'express';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // Image uploads arrive as base64 data URLs (and older decks still embed them).
  app.use(json({ limit: '25mb' }));
  app.enableCors({ origin: (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',') });
  app.setGlobalPrefix('api');
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  console.log(`COpresentation API on http://localhost:${port}/api`);
}
bootstrap();
