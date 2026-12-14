-- Works library: COdesign's past projects, shown in decks as case-study slides.
create table if not exists public.works (
  id           uuid primary key default gen_random_uuid(),
  name         text        not null default '',
  client       text        not null default '',
  services     jsonb       not null default '[]'::jsonb,
  industry     text        not null default '',
  year         text        not null default '',
  url          text        not null default '',
  color        text        not null default '#1a1a1a',
  cover        text        not null default '',
  cover_layout text        not null default 'split',
  galleries    jsonb       not null default '[]'::jsonb,
  added_by     text        not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists works_updated_at_idx on public.works (updated_at desc);

alter table public.works enable row level security;
grant select, insert, update, delete on public.works to service_role;
