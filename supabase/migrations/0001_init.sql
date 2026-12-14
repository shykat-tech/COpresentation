-- Milestone 2 foundation: decks, reference library, activity feed, asset storage.
--
-- Authentication is not wired up yet, so people are stored as plain names (text)
-- and every table has row level security ON with NO policies: the browser (publishable
-- key) can read or write nothing, and only the NestJS API (secret key) gets through.
-- When auth lands, a later migration adds `profiles`, user-id columns and role policies.

create table if not exists public.decks (
  id          text primary key check (id ~ '^[a-z0-9-]+$'),
  title       text        not null,
  client      jsonb       not null,
  created_by  text        not null default '',
  created_via text        not null default 'web' check (created_via in ('web', 'mcp')),
  theme       jsonb       not null,
  settings    jsonb       not null,
  slides      jsonb       not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists decks_updated_at_idx on public.decks (updated_at desc);

create table if not exists public.reference_items (
  id              uuid primary key default gen_random_uuid(),
  url             text        not null,
  site_name       text        not null default '',
  site_type       text        not null default '',
  section         text        not null default '',
  service         text        not null default 'tech' check (service in ('tech', 'design')),
  industry        text        not null default '',
  added_by        text        not null default '',
  rating          smallint    check (rating between 1 and 5),
  notes           text        not null default '',
  shot_status     text        not null default 'pending' check (shot_status in ('pending', 'ready', 'failed')),
  shot_error      text,
  screenshot_path text,
  section_path    text,
  section_box     jsonb,
  page_size       jsonb,
  sections        jsonb,
  auto_picked     boolean     not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists reference_items_created_at_idx on public.reference_items (created_at desc);
create index if not exists reference_items_site_type_idx on public.reference_items (lower(site_type));
create index if not exists reference_items_industry_idx on public.reference_items (lower(industry));

create table if not exists public.activity (
  id          bigint generated always as identity primary key,
  actor       text        not null default '',
  verb        text        not null,
  target_type text        not null check (target_type in ('deck', 'reference')),
  target_id   text        not null,
  meta        jsonb       not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists activity_created_at_idx on public.activity (created_at desc);

alter table public.decks           enable row level security;
alter table public.reference_items enable row level security;
alter table public.activity        enable row level security;

-- Public bucket: images in decks are shown to clients from a plain link, so reads are
-- public; uploads only happen through the API with the secret key.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('assets', 'assets', true, 20971520,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'])
on conflict (id) do nothing;
