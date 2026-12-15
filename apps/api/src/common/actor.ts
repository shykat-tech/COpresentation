import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthedRequest } from '../auth/auth.module';

/**
 * Who is making the request, as the name shown in "added by", "created by" and the activity
 * feed: the signed-in person's name (set by AuthGuard from their Google account).
 */
export const Actor = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const user = ctx.switchToHttp().getRequest<AuthedRequest>().user;
  return (user?.name || user?.email || 'Someone')
    .replace(/[\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 80);
});
