import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { isLocalHost, type AgentConnection, type AgentRequest, type UserProfile } from '@pm-deck/shared';
import { AuthService } from '../auth/auth.module';
import { SupabaseService } from '../supabase/supabase.service';
import { MemoryConnectionStore, SupabaseConnectionStore, type ConnectionRow, type ConnectionStore } from './connection-stores';
import { mcpUrl, webUrl } from './urls';

const TOKEN_MS = 60 * 60 * 1000;
/** Signed in until not used for this long. */
const REFRESH_MS = 60 * 24 * 60 * 60 * 1000;
const CODE_MS = 2 * 60 * 1000;
/** An agent that never got our answer may ask once more with the token it had. */
const REPEAT_MS = 2 * 60 * 1000;
const TOUCH_MS = 5 * 60 * 1000;
const MAX_KEYS = 20;

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const secret = (prefix: string) => `${prefix}_${randomBytes(32).toString('base64url')}`;
const inMs = (ms: number) => new Date(Date.now() + ms).toISOString();
const line = (v: unknown, max: number) =>
  typeof v === 'string'
    ? v
        .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : '';

/** An OAuth error, as RFC 6749 wants it told. */
export class OAuthError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

interface Client {
  name: string;
  redirects: string[];
}

interface Code {
  userId: string;
  clientId: string;
  name: string;
  redirect: string;
  challenge: string;
  until: number;
}

export interface Tokens {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
}

/** Schemes that run or show something in the browser instead of opening an app. */
const UNSAFE_SCHEME = /^(javascript|data|vbscript|file|blob|about|view-source|filesystem|ftp|wss?|intent):$/;

/** Where an agent may be sent back to: https, an app on the person's own computer, or an app's own scheme (cursor://…). */
function goodRedirect(uri: unknown): uri is string {
  if (typeof uri !== 'string' || uri.length > 400) return false;
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.hash || u.username || u.password) return false;
  if (u.protocol === 'https:') return true;
  if (u.protocol === 'http:') return isLocalHost(u.hostname);
  return !UNSAFE_SCHEME.test(u.protocol);
}

/** Exactly the registered address; on the person's own computer the port may differ (RFC 8252). */
function sameRedirect(registered: string, asked: string): boolean {
  if (registered === asked) return true;
  const [a, b] = [new URL(registered), new URL(asked)];
  if (a.protocol !== 'http:' || b.protocol !== 'http:' || !isLocalHost(a.hostname)) return false;
  return a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
}

/**
 * Agents connected to COpresentation: who they act for, and their tokens (only hashes are kept). An agent signs in with
 * OAuth (code + PKCE, tokens renewed in place) or carries a personal key a person made on /agents.
 */
@Injectable()
export class ConnectionsService {
  private readonly store: ConnectionStore;
  private readonly codes = new Map<string, Code>();
  private readonly signKey: Buffer;

  constructor(
    supabase: SupabaseService,
    private readonly auth: AuthService,
  ) {
    this.store = supabase.configured ? new SupabaseConnectionStore(supabase) : new MemoryConnectionStore();
    // Registered agents aren't stored: their id is what they registered, signed. The key comes from the server's own secret.
    this.signKey = createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY || randomBytes(32)).update('copresentation agent registration').digest();
  }

  // ---------- registration (RFC 7591) ----------

  register(body: unknown) {
    const b = (body ?? {}) as Record<string, unknown>;
    const redirects = Array.isArray(b.redirect_uris) ? b.redirect_uris : [];
    if (!redirects.length || redirects.length > 6 || !redirects.every(goodRedirect))
      throw new OAuthError('invalid_redirect_uri', 'redirect_uris must be 1–6 https, localhost or app addresses');
    const name = line(b.client_name, 60) || 'An agent';
    const id = Buffer.from(JSON.stringify([randomBytes(6).toString('base64url'), name, ...redirects])).toString('base64url');
    return {
      client_id: `${id}.${this.sign(id)}`,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name,
      redirect_uris: redirects as string[],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };
  }

  private sign = (id: string) => createHmac('sha256', this.signKey).update(id).digest('base64url').slice(0, 32);

  private client(clientId: unknown): Client {
    const unknown = () => new OAuthError('invalid_client', 'Unknown client_id: register again', 401);
    const [id, mark, more] = typeof clientId === 'string' ? clientId.split('.') : [];
    if (!id || !mark || more !== undefined) throw unknown();
    const [a, b] = [Buffer.from(mark), Buffer.from(this.sign(id))];
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw unknown();
    const [, name, ...redirects] = JSON.parse(Buffer.from(id, 'base64url').toString('utf8')) as string[];
    return { name, redirects };
  }

  // ---------- the person says yes (page /connect) ----------

  private check(q: Record<string, unknown>) {
    let client: Client;
    try {
      client = this.client(q.client_id);
    } catch {
      throw new BadRequestException('This connection request isn’t known here. Go back to your agent, remove COpresentation there and add it again.');
    }
    const redirect = typeof q.redirect_uri === 'string' ? q.redirect_uri : client.redirects.length === 1 ? client.redirects[0] : '';
    if (!goodRedirect(redirect) || !client.redirects.some((r) => sameRedirect(r, redirect)))
      throw new BadRequestException('This connection request leads somewhere the agent didn’t register. For your safety it was stopped. Start again from your agent.');
    const challenge = typeof q.code_challenge === 'string' ? q.code_challenge : '';
    if (q.response_type !== 'code' || q.code_challenge_method !== 'S256' || !/^[\w-]{43}$/.test(challenge) || !this.forUs(q.resource))
      throw new BadRequestException('This connection request is incomplete. Start again from your agent; if it keeps happening, use a personal key instead (page “Connect Claude”).');
    return { client, redirect, challenge };
  }

  /** Tokens are only for this server (RFC 8707); agents that don't name one mean this one. */
  private forUs(resource: unknown): boolean {
    if (resource === undefined || resource === '') return true;
    return typeof resource === 'string' && resource.replace(/\/+$/, '') === mcpUrl();
  }

  describe(q: Record<string, unknown>): AgentRequest {
    const { client, redirect } = this.check(q);
    const u = new URL(redirect);
    const local = u.protocol !== 'https:';
    return { name: agentName(client.name), goesTo: u.protocol === 'https:' ? u.host : u.protocol === 'http:' ? 'this computer' : `the ${u.protocol.slice(0, -1)} app`, local };
  }

  /** Where the browser goes next: back to the agent, with a code or with "no". */
  answer(q: Record<string, unknown>, allow: boolean, user: UserProfile): string {
    const { client, redirect, challenge } = this.check(q);
    const to = new URL(redirect);
    if (allow) {
      const now = Date.now();
      for (const [k, c] of this.codes) if (c.until < now) this.codes.delete(k);
      const code = secret('coc');
      this.codes.set(hash(code), { userId: user.id, clientId: q.client_id as string, name: client.name, redirect, challenge, until: now + CODE_MS });
      to.searchParams.set('code', code);
    } else to.searchParams.set('error', 'access_denied');
    if (typeof q.state === 'string') to.searchParams.set('state', q.state);
    to.searchParams.set('iss', webUrl());
    return to.toString();
  }

  // ---------- tokens ----------

  async token(body: unknown): Promise<Tokens> {
    const b = (body ?? {}) as Record<string, unknown>;
    if (!this.forUs(b.resource)) throw new OAuthError('invalid_target', 'Tokens are only issued for this MCP server');
    if (b.grant_type === 'authorization_code') return this.exchange(b);
    if (b.grant_type === 'refresh_token') return this.refresh(b);
    throw new OAuthError('unsupported_grant_type', 'Use authorization_code or refresh_token');
  }

  private async exchange(b: Record<string, unknown>): Promise<Tokens> {
    this.client(b.client_id);
    const bad = () => new OAuthError('invalid_grant', 'The code is wrong, used or expired');
    const key = hash(String(b.code ?? ''));
    const code = this.codes.get(key);
    this.codes.delete(key); // one try each
    if (!code || code.until < Date.now() || code.clientId !== b.client_id) throw bad();
    if (b.redirect_uri !== undefined && b.redirect_uri !== code.redirect) throw bad();
    const verifier = String(b.code_verifier ?? '');
    if (!/^[\w.~-]{43,128}$/.test(verifier) || createHash('sha256').update(verifier).digest('base64url') !== code.challenge) throw bad();
    if (!(await this.auth.byId(code.userId))) throw bad();
    await this.store.removeExpired();
    await this.store.removeClient(code.userId, code.clientId);
    const { tokens, row } = this.issue();
    await this.store.add({ user_id: code.userId, kind: 'app', name: code.name, client_id: code.clientId, ...row });
    return tokens;
  }

  private issue() {
    const tokens: Tokens = { access_token: secret('coa'), token_type: 'Bearer', expires_in: TOKEN_MS / 1000, refresh_token: secret('cor') };
    return {
      tokens,
      row: {
        token_hash: hash(tokens.access_token),
        token_expires_at: inMs(TOKEN_MS),
        refresh_hash: hash(tokens.refresh_token),
        refresh_expires_at: inMs(REFRESH_MS),
      },
    };
  }

  private async refresh(b: Record<string, unknown>): Promise<Tokens> {
    const bad = () => new OAuthError('invalid_grant', 'Sign in again');
    this.client(b.client_id);
    const used = hash(String(b.refresh_token ?? ''));
    let row = await this.store.find('refresh_hash', used);
    if (!row) {
      const old = await this.store.find('old_refresh_hash', used);
      if (!old || old.client_id !== b.client_id) throw bad();
      if (!old.refreshed_at || Date.now() - Date.parse(old.refreshed_at) > REPEAT_MS) {
        // A token that was replaced long ago: somebody has a copy. Neither may go on.
        await this.store.remove(old.id);
        throw bad();
      }
      row = old;
    }
    if (row.client_id !== b.client_id || !row.refresh_expires_at || Date.parse(row.refresh_expires_at) < Date.now()) throw bad();
    if (!(await this.auth.byId(row.user_id))) throw bad();
    const { tokens, row: next } = this.issue();
    if (!(await this.store.renew(row.id, row.refresh_hash!, { ...next, old_refresh_hash: used, refreshed_at: new Date().toISOString() }))) throw bad();
    return tokens;
  }

  /** The agent signs itself out (RFC 7009): always "done", whatever the token was. */
  async revoke(token: unknown): Promise<void> {
    if (typeof token !== 'string' || !token) return;
    const h = hash(token);
    const row = (await this.store.find('token_hash', h)) ?? (await this.store.find('refresh_hash', h));
    if (row?.kind === 'app') await this.store.remove(row.id);
  }

  /** Who a request's bearer token acts for, with their role as it is now; null = sign in (again). */
  async userFor(header: string | undefined): Promise<{ user: UserProfile; agent: string; connectionId: string } | null> {
    const token = /^Bearer\s+(co[ak]_[\w-]{43})$/i.exec(header ?? '')?.[1];
    if (!token) return null;
    const row = await this.store.find('token_hash', hash(token));
    if (!row || (row.token_expires_at && Date.parse(row.token_expires_at) < Date.now())) return null;
    const user = await this.auth.byId(row.user_id);
    if (!user) return null;
    if (!row.last_used_at || Date.now() - Date.parse(row.last_used_at) > TOUCH_MS) void this.store.touch(row.id).catch(() => undefined);
    return { user, agent: agentName(row.name), connectionId: row.id };
  }

  // ---------- the page /agents ----------

  private view = (r: ConnectionRow): AgentConnection => ({
    id: r.id,
    kind: r.kind,
    name: r.kind === 'app' ? agentName(r.name) : r.name,
    createdAt: r.created_at,
    ...(r.last_used_at ? { lastUsedAt: r.last_used_at } : {}),
  });

  async mine(user: UserProfile): Promise<AgentConnection[]> {
    await this.store.removeExpired();
    return (await this.store.list(user.id)).map(this.view);
  }

  /** Everyone else's, for admins. */
  async others(user: UserProfile): Promise<AgentConnection[]> {
    const people = new Map((await this.auth.list()).map((p) => [p.id, p.name || p.email]));
    return (await this.store.list()).filter((r) => r.user_id !== user.id).map((r) => ({ ...this.view(r), person: people.get(r.user_id) ?? 'Someone' }));
  }

  /** The key itself is in this answer and nowhere else. */
  async createKey(user: UserProfile, rawName: unknown): Promise<{ key: string; connection: AgentConnection }> {
    const name = line(rawName, 60);
    if (!name) throw new BadRequestException('Give the key a name, so you know later what uses it.');
    if ((await this.store.list(user.id)).filter((r) => r.kind === 'key').length >= MAX_KEYS)
      throw new BadRequestException(`You have ${MAX_KEYS} keys already. Remove one you don’t use any more.`);
    const key = secret('cok');
    const row = await this.store.add({
      user_id: user.id,
      kind: 'key',
      name,
      client_id: null,
      token_hash: hash(key),
      token_expires_at: null,
      refresh_hash: null,
      refresh_expires_at: null,
    });
    return { key, connection: this.view(row) };
  }

  async disconnect(id: string, user: UserProfile): Promise<{ ok: true }> {
    if (!/^[0-9a-f-]{36}$/i.test(id) || !(await this.store.remove(id, user.role === 'admin' ? undefined : user.id)))
      throw new NotFoundException('That agent isn’t connected any more.');
    return { ok: true };
  }
}

/** "Claude Code (copresentation)" → "Claude Code". */
const agentName = (name: string) => (/claude code/i.test(name) ? 'Claude Code' : /^claude\b/i.test(name) ? 'Claude' : name.replace(/\s*\(.*\)$/, '') || name);
