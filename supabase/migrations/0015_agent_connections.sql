-- Claude and other agents connected to COpresentation (MCP). One row = one agent of one person: signed in with OAuth
-- ('app', tokens renewed in place) or with a personal key ('key'). Tokens are stored as SHA-256 hashes only.
create table if not exists public.agent_connections (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid        not null references public.profiles (id) on delete cascade,
  kind               text        not null check (kind in ('app', 'key')),
  name               text        not null,
  client_id          text,
  token_hash         text        not null unique,
  token_expires_at   timestamptz,
  refresh_hash       text unique,
  -- The refresh token before the current one: used again long after, somebody else has a copy.
  old_refresh_hash   text,
  refreshed_at       timestamptz,
  refresh_expires_at timestamptz,
  created_at         timestamptz not null default now(),
  last_used_at       timestamptz
);
create index if not exists agent_connections_user_idx on public.agent_connections (user_id);
create index if not exists agent_connections_old_refresh_idx on public.agent_connections (old_refresh_hash);

alter table public.agent_connections enable row level security;
grant select, insert, update, delete on public.agent_connections to service_role;
