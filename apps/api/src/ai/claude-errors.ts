import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import type { Response } from 'express';

const OVERLOADED = 'Claude is overloaded at the moment. Try again in a minute.';

/**
 * Errors from the Claude API, in words a PM can act on (instead of "Internal server error"). Used by the global
 * filter below and by background jobs (deck builder) that store a message.
 */
export function claudeError(e: unknown): { status: number; message: string } | null {
  // A connection error is an APIError too (without a status), so it comes first.
  if (e instanceof Anthropic.APIConnectionError) {
    return { status: HttpStatus.SERVICE_UNAVAILABLE, message: 'Couldn’t reach Claude just now. Try again in a moment.' };
  }
  if (!(e instanceof Anthropic.APIError)) return null;
  const raw = String(e.message ?? '');
  if (/credit balance/i.test(raw)) {
    return {
      status: HttpStatus.SERVICE_UNAVAILABLE,
      message: 'The Claude account is out of credits, so AI features are paused. An admin can top it up in the Anthropic Console (Plans & Billing).',
    };
  }
  // Overloaded halfway through an answer: the error arrives inside the stream, without a status.
  if (/overloaded/i.test(raw)) return { status: HttpStatus.SERVICE_UNAVAILABLE, message: OVERLOADED };
  switch (e.status) {
    case 401:
    case 403:
      return { status: HttpStatus.SERVICE_UNAVAILABLE, message: 'The Claude API key isn’t valid any more. An admin needs to update ANTHROPIC_API_KEY on the server.' };
    case 404:
      return { status: HttpStatus.SERVICE_UNAVAILABLE, message: 'The Claude model set on the server isn’t available. An admin needs to check CLAUDE_MODEL.' };
    case 413:
      return { status: HttpStatus.PAYLOAD_TOO_LARGE, message: 'That’s too much for Claude in one go. Try a smaller picture or less text.' };
    case 429:
      return { status: HttpStatus.TOO_MANY_REQUESTS, message: 'Claude is getting too many requests right now. Wait a minute and try again.' };
    case 500:
    case 529:
      return { status: HttpStatus.SERVICE_UNAVAILABLE, message: OVERLOADED };
    default:
      return {
        status: HttpStatus.BAD_GATEWAY,
        message: `Claude couldn’t answer (${e.status ?? 'error'}). Try again; if it keeps happening, tell an admin.`,
      };
  }
}

/**
 * What to tell a person about any error: Claude's in plain words, our own as written, and `fallback` for the rest
 * (a library's or the browser's message means nothing to a PM; log it instead).
 */
export function plainError(e: unknown, fallback: string): string {
  return claudeError(e)?.message ?? (e instanceof HttpException ? e.message : fallback);
}

@Catch(Anthropic.APIError, Anthropic.APIConnectionError)
export class ClaudeErrorFilter implements ExceptionFilter {
  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const known = claudeError(e) ?? { status: HttpStatus.BAD_GATEWAY, message: 'Claude couldn’t answer. Try again.' };
    console.warn('[claude]', (e as Error).message);
    res.status(known.status).json({ statusCode: known.status, message: known.message });
  }
}
