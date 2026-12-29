import {
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Get,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  Patch,
  ServiceUnavailableException,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { User } from '@supabase/supabase-js';
import { isRole, roleAtLeast, ROLES, type Role, type UserProfile } from '@pm-deck/shared';
import { SupabaseService } from '../supabase/supabase.service';

/** The least role a route needs. Without it: reading needs viewer, changing anything needs pm. */
export const MinRole = (role: Role) => SetMetadata('minRole', role);
/** A route anyone may call, signed in or not. */
export const Public = () => SetMetadata('public', true);

export type AuthedRequest = Request & { user?: UserProfile };

interface ProfileRow {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  role: Role;
  created_at: string;
  last_seen_at: string | null;
}

const toProfile = (r: ProfileRow): UserProfile => ({
  id: r.id,
  email: r.email,
  name: r.name,
  avatarUrl: r.avatar_url ?? undefined,
  role: r.role,
  createdAt: r.created_at,
  lastSeenAt: r.last_seen_at ?? undefined,
});

const list = (v: string | undefined) =>
  (v ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

/** Signed-in requests are checked again after this long, so role changes apply within a minute. */
const CACHE_MS = 60_000;

/** Supabase didn't answer. Not the person's fault: a 503, never a 401 (the web app signs people out on a 401). */
const unavailable = () => new ServiceUnavailableException('Couldn’t check your sign-in just now. Try again in a moment.');

/** Without Supabase (local JSON files) there is nobody to sign in: everyone is a local admin. */
const LOCAL_USER: UserProfile = { id: 'local', email: '', name: 'Local', role: 'admin' };

@Injectable()
export class AuthService {
  private readonly log = new Logger('Auth');
  private cache = new Map<string, { user: UserProfile; until: number }>();
  /** Checks under way, so a page's many requests at once ask Supabase only once. */
  private checking = new Map<string, Promise<UserProfile>>();

  constructor(private readonly supabase: SupabaseService) {
    if (!supabase.configured) this.log.warn('Supabase is not configured: sign-in is off, everyone is a local admin.');
  }

  get domains() {
    return list(process.env.ALLOWED_EMAIL_DOMAINS ?? 'co.design');
  }

  /** The person behind a request's `Authorization: Bearer <access token>`. */
  async userFor(header: string | undefined): Promise<UserProfile> {
    if (!this.supabase.configured) return LOCAL_USER;
    const token = /^Bearer\s+(.+)$/i.exec(header ?? '')?.[1];
    if (!token) throw new UnauthorizedException('Sign in to continue.');
    const hit = this.cache.get(token);
    if (hit && hit.until > Date.now()) return hit.user;
    let check = this.checking.get(token);
    if (!check) {
      check = this.check(token).finally(() => this.checking.delete(token));
      this.checking.set(token, check);
    }
    return check;
  }

  private async check(token: string): Promise<UserProfile> {
    const ask = () => this.supabase.db.auth.getUser(token);
    /** Only a clear "no" ends the session; no connection, a Supabase error or its rate limit doesn't. */
    const noAnswer = (e: { status?: number } | null) => Boolean(e) && !(e!.status && e!.status >= 400 && e!.status < 500 && e!.status !== 429);
    let { data, error } = await ask();
    if (noAnswer(error)) {
      await new Promise((r) => setTimeout(r, 400));
      ({ data, error } = await ask());
    }
    if (noAnswer(error)) {
      this.log.warn(`Supabase sign-in check failed: ${error!.message}`);
      throw unavailable();
    }
    if (error || !data.user) throw new UnauthorizedException('Your session has ended. Sign in again.');
    const email = (data.user.email ?? '').toLowerCase();
    const domains = this.domains;
    if (!email || (domains.length && !domains.some((d) => email.endsWith(`@${d}`)))) {
      throw new ForbiddenException(`Sign in with your ${domains.map((d) => `@${d}`).join(' or ')} account.`);
    }
    const user = await this.profileFor(data.user, email);
    if (this.cache.size > 2000) this.cache.clear();
    this.cache.set(token, { user, until: Date.now() + CACHE_MS });
    return user;
  }

  /** Loads the person's profile, creating it on their first sign-in. */
  private async profileFor(u: User, email: string): Promise<UserProfile> {
    const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
    const name = String(meta.full_name ?? meta.name ?? email.split('@')[0]).slice(0, 80);
    const avatar =
      typeof meta.avatar_url === 'string' ? meta.avatar_url : typeof meta.picture === 'string' ? meta.picture : null;
    const db = this.supabase.db;
    const found = await db.from('profiles').select('*').eq('id', u.id).maybeSingle<ProfileRow>();
    if (found.error) {
      this.log.warn(`profiles: ${found.error.message}`);
      throw unavailable();
    }
    if (found.data) {
      const row = found.data;
      const patch: Partial<ProfileRow> = { last_seen_at: new Date().toISOString() };
      if (!row.name && name) patch.name = name;
      if (avatar && row.avatar_url !== avatar) patch.avatar_url = avatar;
      await db.from('profiles').update(patch).eq('id', u.id);
      return toProfile({ ...row, ...patch });
    }
    const def = process.env.DEFAULT_ROLE;
    const role: Role = list(process.env.ADMIN_EMAILS).includes(email)
      ? 'admin'
      : isRole(def) && def !== 'admin'
        ? def
        : 'pm';
    const row = { id: u.id, email, name, avatar_url: avatar, role, last_seen_at: new Date().toISOString() };
    const ins = await db.from('profiles').upsert(row, { onConflict: 'id', ignoreDuplicates: true });
    if (ins.error) throw new Error(`profiles: ${ins.error.message}`);
    const again = await db.from('profiles').select('*').eq('id', u.id).single<ProfileRow>();
    if (again.error) throw new Error(`profiles: ${again.error.message}`);
    this.log.log(`New user ${email} (${again.data.role})`);
    return toProfile(again.data);
  }

  /** The person a connected agent acts for, as they are now (role, still allowed in); null when they're gone. */
  async byId(id: string): Promise<UserProfile | null> {
    if (!this.supabase.configured) return id === LOCAL_USER.id ? LOCAL_USER : null;
    const { data, error } = await this.supabase.db.from('profiles').select('*').eq('id', id).maybeSingle<ProfileRow>();
    if (error) {
      this.log.warn(`profiles: ${error.message}`);
      throw unavailable();
    }
    const domains = this.domains;
    if (!data || (domains.length && !domains.some((d) => data.email.toLowerCase().endsWith(`@${d}`)))) return null;
    return toProfile(data);
  }

  async list(): Promise<UserProfile[]> {
    if (!this.supabase.configured) return [LOCAL_USER];
    const { data, error } = await this.supabase.db
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: true })
      .returns<ProfileRow[]>();
    if (error) throw new Error(`profiles: ${error.message}`);
    return (data ?? []).map(toProfile);
  }

  async setRole(id: string, role: Role): Promise<UserProfile> {
    if (!this.supabase.configured) throw new BadRequestException('Roles need Supabase.');
    const db = this.supabase.db;
    const cur = await db.from('profiles').select('*').eq('id', id).maybeSingle<ProfileRow>();
    if (cur.error) throw new Error(`profiles: ${cur.error.message}`);
    if (!cur.data) throw new NotFoundException('No such person.');
    if (cur.data.role === 'admin' && role !== 'admin') {
      const admins = await db.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin');
      if ((admins.count ?? 0) <= 1) throw new BadRequestException('There must always be at least one Admin.');
    }
    const { data, error } = await db.from('profiles').update({ role }).eq('id', id).select('*').single<ProfileRow>();
    if (error) throw new Error(`profiles: ${error.message}`);
    // Drop cached sessions of that person so the new role applies on their next request.
    for (const [k, v] of this.cache) if (v.user.id === id) this.cache.delete(k);
    return toProfile(data);
  }
}

/** The signed-in person (set by AuthGuard). */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): UserProfile => ctx.switchToHttp().getRequest<AuthedRequest>().user ?? LOCAL_USER,
);

/** Every route needs a signed-in @co.design person with enough rights (see MinRole). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>('public', targets)) return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (req.method === 'OPTIONS') return true;
    const user = await this.auth.userFor(req.header('authorization'));
    req.user = user;
    const min =
      this.reflector.getAllAndOverride<Role>('minRole', targets) ??
      (req.method === 'GET' || req.method === 'HEAD' ? 'viewer' : 'pm');
    if (!roleAtLeast(user.role, min)) {
      const label = ROLES.find((r) => r.value === min)?.label ?? min;
      throw new ForbiddenException(`This needs the ${label} role. Ask an Admin.`);
    }
    return true;
  }
}

@Controller()
export class UsersController {
  constructor(private readonly auth: AuthService) {}

  /** The signed-in person (any role). */
  @Get('me')
  me(@CurrentUser() user: UserProfile) {
    return user;
  }

  /** Teammates' names (any role): @mentions in comments, reviewers. */
  @Get('team')
  async team() {
    return (await this.auth.list()).map((u) => ({ id: u.id, name: u.name, role: u.role }));
  }

  @Get('users')
  @MinRole('admin')
  list() {
    return this.auth.list();
  }

  @Patch('users/:id')
  @MinRole('admin')
  setRole(@Param('id') id: string, @Body() body: { role?: unknown }) {
    if (!isRole(body?.role)) throw new BadRequestException('role must be admin, pm or viewer');
    return this.auth.setRole(id, body.role);
  }
}

@Module({
  controllers: [UsersController],
  providers: [AuthService, { provide: APP_GUARD, useClass: AuthGuard }],
  exports: [AuthService],
})
export class AuthModule {}
