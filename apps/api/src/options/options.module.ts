import { Controller, Delete, Get, Global, Injectable, Logger, Module, NotFoundException, Param } from '@nestjs/common';
import { cleanOption, mergeOptions, OPTION_KINDS, optionKey, STARTER_OPTIONS, type FieldOptions, type OptionKind, type OptionUse } from '@pm-deck/shared';
import type { ActorRef } from '../common/actor';
import { storeError } from '../common/store-error';
import { SupabaseService } from '../supabase/supabase.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Values for the "type or pick" fields: what is in use anywhere, plus what people typed before (table field_options). */
@Injectable()
export class OptionsService {
  private readonly log = new Logger('Options');
  constructor(private readonly supabase: SupabaseService) {}

  async list(): Promise<FieldOptions> {
    if (!this.supabase.configured) return mergeOptions();
    const db = this.supabase.db;
    // Decks aren't read: the wizard's industry is remembered below, and it can't be corrected on a deck, so a typo could never leave.
    const [refs, works, logos, saved] = await Promise.all([
      db.from('reference_items').select('site_type, section, industry').limit(2000),
      db.from('works').select('industry, services').limit(2000),
      db.from('logos').select('industry').limit(2000),
      db.from('field_options').select('id, kind, value').limit(5000),
    ]);
    // Suggestions only: a list that can't be read is left out, the form still works.
    for (const r of [refs, works, logos, saved]) if (r.error) this.log.warn(`Could not read some options: ${r.error.message}`);
    const uses: OptionUse[] = [
      ...(refs.data ?? []).flatMap((r) => [
        { kind: 'siteType' as const, value: r.site_type, where: 'reference' },
        { kind: 'section' as const, value: r.section, where: 'reference' },
        { kind: 'industry' as const, value: r.industry, where: 'reference' },
      ]),
      ...(works.data ?? []).flatMap((w) => [
        { kind: 'industry' as const, value: w.industry, where: 'work' },
        ...(Array.isArray(w.services) ? w.services : []).map((value: unknown) => ({ kind: 'service' as const, value, where: 'work' })),
      ]),
      ...(logos.data ?? []).map((l) => ({ kind: 'industry' as const, value: l.industry, where: 'logo' })),
    ];
    return mergeOptions(uses, saved.data ?? []);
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

  /** Take a typed value off the list (things that use it keep it, and it is offered as long as they do). */
  async remove(id: string) {
    if (!UUID.test(id)) throw new NotFoundException('That value isn’t on the list any more.');
    const { error } = await this.supabase.db.from('field_options').delete().eq('id', id);
    if (error) throw storeError('remove the value', error.message);
    return { ok: true as const };
  }
}

@Controller('options')
export class OptionsController {
  constructor(private readonly options: OptionsService) {}

  @Get()
  list() {
    return this.options.list();
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.options.remove(id);
  }
}

@Global()
@Module({ controllers: [OptionsController], providers: [OptionsService], exports: [OptionsService] })
export class OptionsModule {}
