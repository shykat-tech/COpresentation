import { Controller, Get, Injectable, Logger, Module, Query } from '@nestjs/common';
import type { ActivityItem, ActivityVerb } from '@pm-deck/shared';
import { SupabaseService } from '../supabase/supabase.service';
import type { ActorRef } from '../common/actor';

/** Repeated edits to the same deck by the same person within this window update one entry. */
const COALESCE_MS = 30 * 60 * 1000;

interface Row {
  id: number;
  actor: string;
  actor_id: string | null;
  verb: ActivityVerb;
  target_type: ActivityItem['targetType'];
  target_id: string;
  meta: ActivityItem['meta'];
  created_at: string;
}

const toItem = (r: Row): ActivityItem => ({
  id: r.id,
  actor: r.actor,
  ...(r.actor_id ? { actorId: r.actor_id } : {}),
  verb: r.verb,
  targetType: r.target_type,
  targetId: r.target_id,
  meta: r.meta ?? {},
  createdAt: r.created_at,
});

@Injectable()
export class ActivityService {
  private readonly log = new Logger('Activity');
  constructor(private readonly supabase: SupabaseService) {}

  /** Never throws: a failed feed entry must not fail the action it describes. */
  async record(
    actor: ActorRef,
    verb: ActivityVerb,
    targetType: ActivityItem['targetType'],
    targetId: string,
    meta: ActivityItem['meta'] = {},
  ) {
    if (!this.supabase.configured) return;
    if (actor.agent) meta = { ...meta, agent: actor.agent };
    try {
      const db = this.supabase.db;
      if (verb === 'deck.updated') {
        const since = new Date(Date.now() - COALESCE_MS).toISOString();
        const { data: recent } = await db
          .from('activity')
          .select('id')
          .eq('verb', verb)
          .eq('target_id', targetId)
          .eq(actor.id ? 'actor_id' : 'actor', actor.id ?? actor.name)
          .gte('created_at', since)
          .order('created_at', { ascending: false })
          .limit(1);
        if (recent?.length) {
          await db.from('activity').update({ created_at: new Date().toISOString(), meta }).eq('id', recent[0].id);
          return;
        }
      }
      const { error } = await db
        .from('activity')
        .insert({ actor: actor.name, actor_id: actor.id, verb, target_type: targetType, target_id: targetId, meta });
      if (error) throw error;
    } catch (err) {
      this.log.warn(`Could not record ${verb} ${targetId}: ${(err as Error).message}`);
    }
  }

  /** Newest first; `before` (an ISO time) pages back through older entries. */
  async list(limit = 20, before?: string): Promise<ActivityItem[]> {
    if (!this.supabase.configured) return [];
    let q = this.supabase.db
      .from('activity')
      .select('*')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(Math.min(Math.max(limit, 1), 100));
    if (before && !Number.isNaN(Date.parse(before))) q = q.lt('created_at', before); // keep microseconds
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data as Row[]).map(toItem);
  }
}

@Controller('activity')
export class ActivityController {
  constructor(private readonly activity: ActivityService) {}

  @Get()
  list(@Query('limit') limit?: string, @Query('before') before?: string) {
    return this.activity.list(Number(limit) || 20, before);
  }
}

@Module({ controllers: [ActivityController], providers: [ActivityService], exports: [ActivityService] })
export class ActivityModule {}
