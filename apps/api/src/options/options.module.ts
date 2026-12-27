import { Controller, Get, Global, Injectable, Logger, Module } from '@nestjs/common';
import { cleanOption, mergeOptions, OPTION_KINDS, optionKey, STARTER_OPTIONS, type FieldOptions, type OptionKind } from '@pm-deck/shared';
import type { ActorRef } from '../common/actor';
import { SupabaseService } from '../supabase/supabase.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const none = (): FieldOptions => ({ industry: [], siteType: [], section: [], service: [] });

/** Values for the "type or pick" fields: what is in use anywhere, plus what people typed before (table field_options). */
@Injectable()
export class OptionsService {
  private readonly log = new Logger('Options');
  constructor(private readonly supabase: SupabaseService) {}

  async list(): Promise<FieldOptions> {
    if (!this.supabase.configured) return mergeOptions();
    const db = this.supabase.db;
    const [refs, works, logos, decks, saved] = await Promise.all([
      db.from('reference_items').select('site_type, section, industry').limit(2000),
      db.from('works').select('industry, services').limit(2000),
      db.from('logos').select('industry').limit(2000),
      db.from('decks').select('industry:client->>industry').limit(2000),
      db.from('field_options').select('kind, value').limit(5000),
    ]);
    // Suggestions only: a list that can't be read is left out, the form still works.
    for (const r of [refs, works, logos, decks, saved]) if (r.error) this.log.warn(`Could not read some options: ${r.error.message}`);
    const used = none();
    const typed = none();
    for (const r of refs.data ?? []) {
      used.siteType.push(r.site_type);
      used.section.push(r.section);
      used.industry.push(r.industry);
    }
    for (const w of works.data ?? []) {
      used.industry.push(w.industry);
      if (Array.isArray(w.services)) used.service.push(...w.services);
    }
    for (const x of [...(logos.data ?? []), ...(decks.data ?? [])]) used.industry.push(x.industry as string);
    for (const o of saved.data ?? []) typed[o.kind as OptionKind]?.push(o.value);
    return mergeOptions(used, typed);
  }

  /** Keep new values for next time. Runs next to a save and never makes it fail. */
  async remember(values: Partial<Record<OptionKind, string | string[]>>, by?: ActorRef): Promise<void> {
    if (!this.supabase.configured) return;
    const rows = new Map<string, { kind: OptionKind; value: string; key: string; added_by_id: string | null }>();
    for (const kind of OPTION_KINDS) {
      const known = new Set(STARTER_OPTIONS[kind].map(optionKey));
      for (const value of [values[kind] ?? []].flat().map(cleanOption)) {
        const key = optionKey(value);
        if (key && !known.has(key)) rows.set(`${kind}:${key}`, { kind, value, key, added_by_id: by?.id && UUID.test(by.id) ? by.id : null });
      }
    }
    if (!rows.size) return;
    try {
      const { error } = await this.supabase.db.from('field_options').upsert([...rows.values()], { onConflict: 'kind,key', ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    } catch (err) {
      this.log.warn(`Could not remember options: ${(err as Error).message}`);
    }
  }
}

@Controller('options')
export class OptionsController {
  constructor(private readonly options: OptionsService) {}

  @Get()
  list() {
    return this.options.list();
  }
}

@Global()
@Module({ controllers: [OptionsController], providers: [OptionsService], exports: [OptionsService] })
export class OptionsModule {}
