-- Deck builder: keep the client research and brief with the deck.
alter table public.decks add column if not exists research jsonb;
alter table public.decks add column if not exists brief text;
