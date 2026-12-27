import { Global, Injectable, Module, ServiceUnavailableException } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { storeError } from '../common/store-error';

export const ASSET_BUCKET = 'assets';

/**
 * Server-side Supabase client using the secret key. It bypasses row level
 * security, so it must never be exposed to the browser.
 */
@Injectable()
export class SupabaseService {
  private client: SupabaseClient | null = null;

  get configured() {
    return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
  }

  get db(): SupabaseClient {
    if (!this.configured) {
      throw new ServiceUnavailableException(
        'This isn’t available: the server has no database. An admin needs to connect Supabase (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY).',
      );
    }
    this.client ??= createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return this.client;
  }

  publicUrl(path: string | null | undefined): string | undefined {
    if (!path) return undefined;
    return this.db.storage.from(ASSET_BUCKET).getPublicUrl(path).data.publicUrl;
  }

  async upload(path: string, bytes: Buffer, contentType: string): Promise<string> {
    const { error } = await this.db.storage
      .from(ASSET_BUCKET)
      .upload(path, bytes, { contentType, upsert: true, cacheControl: '31536000' });
    if (error) throw storeError('save the file', error.message);
    return path;
  }
}

@Global()
@Module({ providers: [SupabaseService], exports: [SupabaseService] })
export class SupabaseModule {}
