-- Deck templates: a template is a deck with `template` set ({ official?, description? }); its slides are the designs
-- of each slide type. `template_id` = the template a client deck last took its design from.
alter table public.decks add column if not exists template jsonb;
alter table public.decks add column if not exists template_id text;
create index if not exists decks_is_template_idx on public.decks ((template is not null));
