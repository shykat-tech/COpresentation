-- Newer Supabase projects don't grant table access to the API roles automatically.
-- Only the server (service_role, i.e. the NestJS API with the secret key) gets access.
-- anon / authenticated (the browser) get nothing until sign-in and role policies land.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.decks, public.reference_items, public.activity to service_role;
grant usage, select on all sequences in schema public to service_role;
