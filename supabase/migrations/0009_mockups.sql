-- Mockup library: photos with a see-through screen (PNG/WebP) plus the screen's corners, used as picture frames.
-- Decks copy the mockup into the picture that uses it, so editing or deleting one here never changes a deck.
create table if not exists public.mockups (
  id           uuid primary key default gen_random_uuid(),
  label        text             not null default '',
  device       text             not null default 'other',
  src          text             not null default '',
  w            integer          not null default 0,
  h            integer          not null default 0,
  quad         jsonb            not null default '[]'::jsonb,
  screen       double precision not null default 1,
  added_by     text             not null default '',
  added_by_id  uuid references auth.users (id) on delete set null,
  created_at   timestamptz      not null default now(),
  updated_at   timestamptz      not null default now()
);
create index if not exists mockups_updated_at_idx on public.mockups (updated_at desc);

alter table public.mockups enable row level security;
grant select, insert, update, delete on public.mockups to service_role;
