# PM Deck

COdesign's in-house pitch deck system: it replaces Canva for client pitches.

- `apps/web`: Next.js deck renderer, editor and dashboard
- `apps/api`: NestJS API (decks, Claude "Ask AI" edits, settings)
- `packages/shared`: deck schema, sample deck and helpers that both apps use (the MCP server will use them later too)

## Run it

```bash
npm install            # also builds packages/shared
cp apps/api/.env.example apps/api/.env      # add ANTHROPIC_API_KEY to enable Ask AI
cp apps/web/.env.example apps/web/.env.local

npm run dev:api        # http://localhost:4000/api
npm run dev:web        # http://localhost:3000
```

Open http://localhost:3000 and pick the Doreen Group sample deck.
If you change `packages/shared`, run `npm run build:shared` again.

## Milestone 1: deck renderer (this commit)

- **Blocks** taken from the current Canva deck: cover, contents (filled in automatically from the dividers), divider, about (long / short / custom), clientele (local / international), services, awards (full / minimal), case study, brief audiences, tone & tagline, what we'll build, COfactor stats, feature + line art, references (primary grid plus a "More references" drawer for secondary and tertiary), sitemap, workflow, tech specs, budget (totals worked out automatically), terms, contact.
- **Look**: dark / light base, with **Regular / Premium / Immersive** layers that can be combined. With "Auto", each slide picks its layer: covers, dividers and "what we'll build" get the strongest layer, content slides get the deck default, and budget, terms and sitemap stay Regular.
- **Immersive**: one Three.js shader backdrop per stage (presets: aurora, grid, particles), colored by the theme or the client's brand. It caps the pixel ratio, pauses when the tab is hidden, shows a still frame for reduced motion and falls back to CSS when WebGL is missing.
- **Brand color**: one client color for the deck, and each slide is set to Default, Tint or Full brand. Contrast is fixed automatically. Case studies use their own client color.
- **Client relationship** (New / Existing / Retainer) sets intro, clientele and awards for you, and you can still change each one. The Tech / Design toggles show or hide service-specific slides.
- **Line art**: a starter SVG library that draws itself in on Premium and Immersive slides. The AI only picks names from it.
- **Editing**: click any text to type over it. Click an image, button, icon or line art to change it by hand (URL, upload, frame, label, link, picker) or with **Ask AI**. **Save changes** shows above the slide whenever there are unsaved edits.
- **Present**: full screen, arrow keys and swipe, responsive down to phones.
- **Settings**: shows that Claude API is the provider and whether it's connected. Changing it is locked.

Decks are stored as JSON in `apps/api/data/decks/` until Supabase is connected.

## Milestone 1.1: feedback round

- **A theme on every slide**: each slide can follow the deck, or be Dark, Light, Brand or any custom color. Text, cards and lines switch color automatically to keep contrast. The accent (neutral or client brand) is set per slide too.
- **New scenes**: Aurora (improved), **Orbs 3D** (glossy deforming spheres that react to the pointer, like the co.design hero), Silk and Mesh. Grid and Particles are gone. Each slide has sliders for **grain, noise / distortion, color intensity and motion speed**, plus "Use this scene on all slides".
- **Text styling**: click any text to change its font (Poppins / Inter Tight), size (40–300%), weight, color, italic, case, alignment and gradient (auto / on / solid), or reset it.
- **Brand intro slide** modeled on the co.design website hero (giant CO / design, tagline, badge, logo slot) on the Orbs 3D scene. Intro: Long = brand hero + about, Short = brand hero only.
- **Clientele**: upload a logo for each client, show logos monochrome or in original colors, add and remove clients.
- **Recognition**: an image for each award (badge or trophy), add and remove awards, images in the minimal strip too.
- **Fix**: descenders (g, y, p) no longer clipped on gradient headings, and headings on light pages read better.
- Older saved decks are migrated automatically (`normalizeDeck`).

## Next milestones

1. Supabase: decks, users, roles (permissions)
2. Reference library: add links, auto-detect the section, auto-capture a screenshot, tags (who added it, site type, section, service), rating
3. Deck builder: client research (quick / focused / deep), brief to blocks, choosing references
4. MCP server so PMs can generate decks from their own Claude; those decks show up on the dashboard
5. Case study library, design-system tokens, more line art and scene presets
