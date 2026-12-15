-- A reference can show a picture someone uploaded instead of the automatic screenshot crop.
-- section_path then points at the upload; the full-page screenshot and section box are kept.
alter table public.reference_items add column if not exists custom_image boolean not null default false;
