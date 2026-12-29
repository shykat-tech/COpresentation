import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthedRequest } from '../auth/auth.module';

/** Who did something: the name shown in the app and, when signed in, their user id. */
export interface ActorRef {
  /** profiles.id (= auth.users.id); null in local mode (no Supabase) or for imported entries. */
  id: string | null;
  name: string;
  /** Set when a connected agent (MCP) acts for them: its name, e.g. "Claude". */
  agent?: string;
}

/** An actor known only by name (imports, older entries). */
export const named = (name: string, id?: string | null): ActorRef => ({ id: id ?? null, name: name || 'Someone' });

/**
 * The signed-in person making the request (set by AuthGuard from their Google account), for
 * "created by" / "added by" and the activity feed.
 */
export const Actor = createParamDecorator((_: unknown, ctx: ExecutionContext): ActorRef => {
  const user = ctx.switchToHttp().getRequest<AuthedRequest>().user;
  const name = (user?.name || user?.email || 'Someone')
    .replace(/[\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 80);
  return { id: user && user.id !== 'local' ? user.id : null, name };
});
