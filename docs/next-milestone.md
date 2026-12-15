# Milestone 2 — Supabase, auth & roles, reference library

## Status (2026-12-14)
- ✅ Done without auth: Supabase foundation (decks, reference_items, activity, `assets` bucket), deck store
  on Supabase with JSON import, reference library, pick references into decks, activity feed.
- ✅ Auth & roles done (2026-12-15): Google sign-in, @co.design only, Admin/PM/Viewer, `profiles` table, API guard,
  read-only UI for viewers, Settings → People. User-id columns next to the name columns done (migration 0007, 2026-12-15).
- (was) Remaining: **2. Auth & roles**. Decided: new Supabase project (done), Supabase Auth + Google restricted to
  `@co.design`, roles Admin / PM / Viewer. Google Cloud OAuth client + Supabase provider setup still to do;
  redirect URI `https://pbivzwiypksjqfkfxzan.supabase.co/auth/v1/callback`. When adding auth: `profiles` table,
  user-id columns next to the current name columns (created_by / added_by / actor), role policies, replace
  the `X-Actor` header with the JWT user.

## Scope
1. **Supabase foundation**
   - Tables: `profiles` (id, name, email, role), `decks` (id, title, client jsonb, created_by,
     created_via web|mcp, theme jsonb, settings jsonb, slides jsonb, updated_at),
     `reference_items` (id, url, site_name, site_type, section, service tech|design, added_by,
     rating, screenshot_path, section_box jsonb, notes, created_at), `activity`
     (id, actor, verb, target_type, target_id, meta jsonb, created_at).
   - RLS policies by role. SQL migrations in `supabase/migrations`.
   - Replace the file store in `DecksService` with a Supabase repository (same 4 methods).
   - Uploaded images (logos, awards, reference shots) → Supabase Storage; decks store URLs, not data URLs.
2. **Auth & roles**
   - Web: Supabase Auth session; API: verify JWT, `@Roles()` guard.
   - Admin: users + settings; PM: decks + references; Viewer: read/present.
3. **Reference library**
   - Page to add a link + tags (site type, section, service); `added_by` automatic.
   - Server-side Playwright screenshot (full page + viewport); AI suggests the valuable section
     and crop box; user can correct. Store shots in Storage.
   - Browse/filter by site type, section, service; rating; search.
4. **Pick references into decks**
   - In the references slide (edit mode): "Add from library" → filtered by deck client industry;
     set tier primary/secondary/tertiary; the slide's image uses the stored section shot.
5. **Activity feed** on the dashboard (reference added, deck created/edited, generated via MCP).

## Done when
- Two users with different roles can log in; permissions enforced in API and UI.
- Decks load/save from Supabase; old JSON decks import via `normalizeDeck`.
- A PM can add a link, get a screenshot + suggested section, tag it, and pull it into a deck.
- Build passes for web + api; manual browser check of library and deck flows.
