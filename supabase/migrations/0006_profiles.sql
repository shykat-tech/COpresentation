-- Sign-in (Supabase Auth + Google) and roles.
-- One profile per signed-in person; the API creates it on their first request.
-- role: admin (users + settings), pm (decks, references, works), viewer (read and present).
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text        not null,
  name         text        not null default '',
  avatar_url   text,
  role         text        not null default 'pm' check (role in ('admin', 'pm', 'viewer')),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz
);
create unique index if not exists profiles_email_idx on public.profiles (lower(email));

-- Only the API (secret key) reads or writes profiles; the browser never queries tables.
alter table public.profiles enable row level security;
grant select, insert, update, delete on public.profiles to service_role;
