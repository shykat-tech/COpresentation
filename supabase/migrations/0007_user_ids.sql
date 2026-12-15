-- Who did it, as a user id next to the name columns (names stay for display and history).
-- Ids point at auth.users; deleting a person keeps their entries with the name and clears the id.
alter table public.decks           add column if not exists created_by_id uuid references auth.users (id) on delete set null;
alter table public.deck_versions   add column if not exists created_by_id uuid references auth.users (id) on delete set null;
alter table public.reference_items add column if not exists added_by_id   uuid references auth.users (id) on delete set null;
alter table public.works           add column if not exists added_by_id   uuid references auth.users (id) on delete set null;
alter table public.activity        add column if not exists actor_id      uuid references auth.users (id) on delete set null;

create index if not exists decks_created_by_id_idx           on public.decks (created_by_id);
create index if not exists reference_items_added_by_id_idx   on public.reference_items (added_by_id);
create index if not exists works_added_by_id_idx             on public.works (added_by_id);
create index if not exists activity_actor_id_idx             on public.activity (actor_id);

-- Backfill entries made before sign-in: a name that matches exactly one person's profile name.
with unique_names as (
  select name, min(id::text)::uuid as id from public.profiles where name <> '' group by name having count(*) = 1
)
update public.decks t set created_by_id = u.id from unique_names u where t.created_by_id is null and t.created_by = u.name;
with unique_names as (
  select name, min(id::text)::uuid as id from public.profiles where name <> '' group by name having count(*) = 1
)
update public.deck_versions t set created_by_id = u.id from unique_names u where t.created_by_id is null and t.created_by = u.name;
with unique_names as (
  select name, min(id::text)::uuid as id from public.profiles where name <> '' group by name having count(*) = 1
)
update public.reference_items t set added_by_id = u.id from unique_names u where t.added_by_id is null and t.added_by = u.name;
with unique_names as (
  select name, min(id::text)::uuid as id from public.profiles where name <> '' group by name having count(*) = 1
)
update public.works t set added_by_id = u.id from unique_names u where t.added_by_id is null and t.added_by = u.name;
with unique_names as (
  select name, min(id::text)::uuid as id from public.profiles where name <> '' group by name having count(*) = 1
)
update public.activity t set actor_id = u.id from unique_names u where t.actor_id is null and t.actor = u.name;
