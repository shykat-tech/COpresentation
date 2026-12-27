-- Values people typed into the "type or pick" fields (industry, site type, section, service), offered everywhere from then on.
create table if not exists public.field_options (
  id          uuid primary key default gen_random_uuid(),
  kind        text        not null,
  value       text        not null,
  -- The value in lower case: "fintech" and "Fintech" are one option.
  key         text        not null,
  added_by_id uuid,
  created_at  timestamptz not null default now(),
  unique (kind, key)
);

alter table public.field_options enable row level security;
grant select, insert, update, delete on public.field_options to service_role;
