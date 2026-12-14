# PM Deck — project guide for Claude Code

COdesign's in-house pitch deck system (replaces Canva). PMs build client pitch decks
from brand templates, a curated **reference library** and AI research; decks are
responsive HTML presented from a link. Primary focus: **tech pitches** (web, apps,
e-commerce), with **design services** as optional add-ons.

## Repo layout (npm workspaces)

- `apps/web` — Next.js 15 (App Router, React 19, TS). Deck renderer, editor, dashboard, settings.
  - `components/deck/blocks/*` — one component per slide block (cover, brandHero, about, clientele,
    services, awards, caseStudy, brief, tone, whatWeBuild, features, feature, references, sitemap,
    workflow, techStack, budget, terms, contact). Registry in `blocks/index.ts`.
  - `components/deck/elements.tsx` — editable leaves: `T` (text), `Img`, `OptImg`, `Btn`, `Ico`, `Art`.
  - `components/deck/SlideView.tsx` — one slide: theme, draft edits, edit bar, Ask AI.
  - `components/deck/theme.ts` — per-slide colors (surface → bg/fg/card/accent, scene colors).
  - `components/deck/ImmersiveBackdrop.tsx` — Three.js scenes: aurora / silk / mesh shaders, orbs 3D.
  - `app/globals.css` — all styling. Slide sizes use container units (cqw/cqh).
- `apps/api` — NestJS 11. Modules: `decks` (file store for now), `ai` (Claude edit-element), `settings`.
- `packages/shared` — deck schema (`deck.ts`), helpers (`utils.ts`: getAt/setAt, visibleSlides,
  resolveLayer, color utils, `normalizeDeck` migration), sample deck (`sample.ts`).
  The web app imports its **source** (webpack alias); the API uses `dist` (`npm run build:shared`).

## Run

```bash
npm install
npm run dev:api   # :4000/api  (rebuilds shared first)
npm run dev:web   # :3000
```
Env: `apps/api/.env` (ANTHROPIC_API_KEY, CLAUDE_MODEL, SUPABASE_*), `apps/web/.env.local` (NEXT_PUBLIC_API_URL).
Reset the sample deck: delete `apps/api/data/decks/doreen-corporate.json` or `POST /api/decks/doreen-corporate/reset`.

## Core concepts (keep these intact)

- **Deck → slides.** Each slide = one `block` + `content` JSON tree. Editable leaves are elements
  `{kind: text|image|button|icon|lineart}` addressed by **path** (`cards.1.title`). Editors and AI
  only ever replace one element at a path.
- **Text styles**: `TextElement.style` {scale, color, weight, italic, upper, font, align, gradient}.
  Size works through `--ts`; every text rule sets `--fs` and uses `calc(var(--fs) * var(--ts, 1))`.
  Gradient headings use `-webkit-text-fill-color` + `--tc` and need bottom padding (descenders).
- **Look**: layers Regular / Premium / Immersive (combinable); slide `style` auto|layer.
  Per slide: `surface` deck|dark|light|brand|custom(+surfaceColor) — text contrast is automatic;
  `accent` neutral|brand; `scene` {preset aurora|orbs|silk|mesh, grain, noise, speed, intensity}.
  AI picks presets/colors only — never writes shader code.
- **Audience settings**: relationship new|existing|retainer → presets for intro
  (long = brandHero + about, short = brandHero, custom, off), clientele, awards. Services tech|design
  toggle service-specific slides.
- **References**: items carry url, siteName, siteType, section, service, addedBy, tier
  (primary on slide; secondary/tertiary in the "More references" drawer).
- **Schema changes**: update `packages/shared`, add a migration step in `normalizeDeck`, keep old decks loading.
- Edits are drafts per slide until **Save changes**; deck-level settings autosave (debounced PUT).

## Conventions

- TypeScript strict everywhere; shared types come from `@pm-deck/shared`, never redefined.
- NestJS: one module per domain; guards for roles; validate request bodies.
- No new UI libraries without reason; styling lives in `globals.css`.
- Immersive scenes: cap pixel ratio, pause on hidden tab, reduced-motion still frame, CSS fallback.
- Don't paste or commit secrets. `.env*` and `apps/api/data/decks/*.json` are gitignored.
- Push to GitLab feature by feature (one branch / MR per milestone or feature).

## Status

- ✅ M1 deck renderer prototype; ✅ M1.1 per-slide themes, scenes + sliders, text styling, logo/award
  images, brand hero (co.design hero style), descender fix.
- ⏭ Next: see `docs/next-milestone.md` (Supabase + auth/roles + reference library).
- Later: deck builder (client research quick/focused/deep, brief → blocks), MCP server so PMs can
  generate decks from their own Claude (decks appear on the dashboard as "<PM> generated a deck
  for <client> via Claude"), case-study library, more line art / scene presets, model switching
  in settings (admin-only, currently locked).
