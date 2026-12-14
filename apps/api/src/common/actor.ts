import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/**
 * Who is making the request. Until sign-in lands, the web app sends the name the
 * person typed (stored in their browser) in the `X-Actor` header. This is a label for
 * the activity feed and "added by", not a security check.
 */
export const Actor = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const raw = ctx.switchToHttp().getRequest<Request>().header('x-actor') ?? '';
  let name = raw;
  try {
    name = decodeURIComponent(raw);
  } catch {
    /* keep raw */
  }
  name = name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80);
  return name || 'Someone';
});
