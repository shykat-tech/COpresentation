-- Version history: snapshots of a deck. Automatic ones are taken while editing (at most every
-- few minutes, oldest pruned); named ones are kept until the deck is deleted.
create table if not exists public.deck_versions (
  id          uuid primary key default gen_random_uuid(),
  deck_id     text        not null references public.decks (id) on delete cascade,
  name        text        not null default '',
  auto        boolean     not null default true,
  created_by  text        not null default '',
  slide_count integer     not null default 0,
  created_at  timestamptz not null default now(),
  deck        jsonb       not null
);
create index if not exists deck_versions_deck_idx on public.deck_versions (deck_id, created_at desc);

alter table public.deck_versions enable row level security;
grant select, insert, update, delete on public.deck_versions to service_role;
