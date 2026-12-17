-- Mockup library: a photo can hold several screens (a laptop and a phone side by side). The first screen stays in
-- quad / screen / device; the others are a list of { quad, screen, device } here.
alter table public.mockups add column if not exists more jsonb not null default '[]'::jsonb;
