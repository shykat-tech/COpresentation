-- Team features: brand kits, comments on slides, public share links and what viewers watched.

-- Brand kits: colors, fonts and logos a PM applies to a deck in one click.
create table if not exists public.brand_kits (
  id           uuid primary key default gen_random_uuid(),
  name         text        not null default '',
  colors       jsonb       not null default '[]'::jsonb,
  fonts        jsonb       not null default '{}'::jsonb,
  logos        jsonb       not null default '[]'::jsonb,
  added_by     text        not null default '',
  added_by_id  uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists brand_kits_updated_at_idx on public.brand_kits (updated_at desc);

-- Comments: pinned to a spot on a slide (x / y in %), or about the whole slide; replies point to the first one.
create table if not exists public.deck_comments (
  id          uuid primary key default gen_random_uuid(),
  deck_id     text        not null references public.decks (id) on delete cascade,
  slide_id    text        not null,
  x           double precision,
  y           double precision,
  body        text        not null,
  author      text        not null default '',
  author_id   uuid references auth.users (id) on delete set null,
  resolved    boolean     not null default false,
  parent_id   uuid references public.deck_comments (id) on delete cascade,
  created_at  timestamptz not null default now()
);
create index if not exists deck_comments_deck_idx on public.deck_comments (deck_id, created_at);

-- Share links: /p/<token> shows the deck (shown slides, no internal notes) to anyone with the link.
create table if not exists public.share_links (
  id          uuid primary key default gen_random_uuid(),
  deck_id     text        not null references public.decks (id) on delete cascade,
  token       text        not null unique,
  label       text        not null default '',
  active      boolean     not null default true,
  created_by  text        not null default '',
  created_by_id uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists share_links_deck_idx on public.share_links (deck_id);

-- Viewer analytics: time per slide per visit (session = one browser tab), summed as reports arrive.
create table if not exists public.share_views (
  link_id     uuid        not null references public.share_links (id) on delete cascade,
  session     text        not null,
  slide_id    text        not null,
  ms          bigint      not null default 0,
  first_at    timestamptz not null default now(),
  last_at     timestamptz not null default now(),
  primary key (link_id, session, slide_id)
);
create index if not exists share_views_link_idx on public.share_views (link_id, last_at desc);

-- Adds a viewer's report to the running total (one round trip, no read-modify-write race).
create or replace function public.add_share_view(p_link uuid, p_session text, p_slide text, p_ms bigint)
returns void language sql security definer set search_path = public as $$
  insert into public.share_views (link_id, session, slide_id, ms)
  values (p_link, p_session, p_slide, p_ms)
  on conflict (link_id, session, slide_id)
  do update set ms = public.share_views.ms + excluded.ms, last_at = now();
$$;

alter table public.brand_kits enable row level security;
alter table public.deck_comments enable row level security;
alter table public.share_links enable row level security;
alter table public.share_views enable row level security;
grant select, insert, update, delete on public.brand_kits, public.deck_comments, public.share_links, public.share_views to service_role;
grant execute on function public.add_share_view(uuid, text, text, bigint) to service_role;
revoke execute on function public.add_share_view(uuid, text, text, bigint) from public, anon, authenticated;
