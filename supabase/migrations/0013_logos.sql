-- Logo library: client logos (a version for light pages and one for dark pages), linked from decks.
create table if not exists public.logos (
  id          uuid primary key default gen_random_uuid(),
  name        text        not null default '',
  on_light    text        not null default '',
  on_dark     text        not null default '',
  industry    text        not null default '',
  scope       text        not null default 'local',
  tags        jsonb       not null default '[]'::jsonb,
  url         text        not null default '',
  added_by    text        not null default '',
  added_by_id uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists logos_name_idx on public.logos (lower(name));

alter table public.logos enable row level security;
grant select, insert, update, delete on public.logos to service_role;
