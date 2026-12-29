import { randomUUID } from 'crypto';
import { storeError } from '../common/store-error';
import type { SupabaseService } from '../supabase/supabase.service';

export interface ConnectionRow {
  id: string;
  user_id: string;
  kind: 'app' | 'key';
  name: string;
  client_id: string | null;
  token_hash: string;
  token_expires_at: string | null;
  refresh_hash: string | null;
  old_refresh_hash: string | null;
  refreshed_at: string | null;
  refresh_expires_at: string | null;
  created_at: string;
  last_used_at: string | null;
}

export type NewConnection = Omit<ConnectionRow, 'id' | 'created_at' | 'last_used_at' | 'old_refresh_hash' | 'refreshed_at'>;
type HashField = 'token_hash' | 'refresh_hash' | 'old_refresh_hash';

export interface ConnectionStore {
  add(row: NewConnection): Promise<ConnectionRow>;
  find(field: HashField, hash: string): Promise<ConnectionRow | null>;
  /** Changes a row only while its refresh token is still `refreshHash`: two renewals at once can't both win. */
  renew(id: string, refreshHash: string, patch: Partial<ConnectionRow>): Promise<boolean>;
  touch(id: string): Promise<void>;
  list(userId?: string): Promise<ConnectionRow[]>;
  /** Without `userId`: anyone's (admins, the server itself). */
  remove(id: string, userId?: string): Promise<boolean>;
  /** The same agent connecting again takes its old place. */
  removeClient(userId: string, clientId: string): Promise<void>;
  /** Sign-ins nobody renewed in time. */
  removeExpired(): Promise<void>;
}

const TABLE = 'agent_connections';

export class SupabaseConnectionStore implements ConnectionStore {
  constructor(private readonly supabase: SupabaseService) {}
  private get table() {
    return this.supabase.db.from(TABLE);
  }

  async add(row: NewConnection) {
    const { data, error } = await this.table.insert(row).select('*').single<ConnectionRow>();
    if (error) throw storeError('connect the agent', error.message);
    return data;
  }
  async find(field: HashField, hash: string) {
    const { data, error } = await this.table.select('*').eq(field, hash).limit(1).maybeSingle<ConnectionRow>();
    if (error) throw storeError('check the connection', error.message);
    return data;
  }
  async renew(id: string, refreshHash: string, patch: Partial<ConnectionRow>) {
    const { data, error } = await this.table.update(patch).eq('id', id).eq('refresh_hash', refreshHash).select('id');
    if (error) throw storeError('renew the connection', error.message);
    return (data ?? []).length > 0;
  }
  async touch(id: string) {
    await this.table.update({ last_used_at: new Date().toISOString() }).eq('id', id);
  }
  async list(userId?: string) {
    let q = this.table.select('*').order('created_at', { ascending: false }).limit(500);
    if (userId) q = q.eq('user_id', userId);
    const { data, error } = await q.returns<ConnectionRow[]>();
    if (error) throw storeError('load the connected agents', error.message);
    return data ?? [];
  }
  async remove(id: string, userId?: string) {
    let q = this.table.delete().eq('id', id);
    if (userId) q = q.eq('user_id', userId);
    const { data, error } = await q.select('id');
    if (error) throw storeError('disconnect the agent', error.message);
    return (data ?? []).length > 0;
  }
  async removeClient(userId: string, clientId: string) {
    const { error } = await this.table.delete().eq('user_id', userId).eq('client_id', clientId);
    if (error) throw storeError('connect the agent', error.message);
  }
  async removeExpired() {
    await this.table.delete().lt('refresh_expires_at', new Date().toISOString());
  }
}

/** Without Supabase (local work): kept until the API restarts. */
export class MemoryConnectionStore implements ConnectionStore {
  private rows = new Map<string, ConnectionRow>();

  async add(row: NewConnection) {
    const full: ConnectionRow = { ...row, id: randomUUID(), old_refresh_hash: null, refreshed_at: null, created_at: new Date().toISOString(), last_used_at: null };
    this.rows.set(full.id, full);
    return { ...full };
  }
  async find(field: HashField, hash: string) {
    const row = [...this.rows.values()].find((r) => r[field] === hash);
    return row ? { ...row } : null;
  }
  async renew(id: string, refreshHash: string, patch: Partial<ConnectionRow>) {
    const row = this.rows.get(id);
    if (!row || row.refresh_hash !== refreshHash) return false;
    Object.assign(row, patch);
    return true;
  }
  async touch(id: string) {
    const row = this.rows.get(id);
    if (row) row.last_used_at = new Date().toISOString();
  }
  async list(userId?: string) {
    return [...this.rows.values()].filter((r) => !userId || r.user_id === userId).reverse();
  }
  async remove(id: string, userId?: string) {
    const row = this.rows.get(id);
    if (!row || (userId && row.user_id !== userId)) return false;
    return this.rows.delete(id);
  }
  async removeClient(userId: string, clientId: string) {
    for (const r of this.rows.values()) if (r.user_id === userId && r.client_id === clientId) this.rows.delete(r.id);
  }
  async removeExpired() {
    const now = Date.now();
    for (const r of this.rows.values()) if (r.refresh_expires_at && Date.parse(r.refresh_expires_at) < now) this.rows.delete(r.id);
  }
}
