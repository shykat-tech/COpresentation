# COpresentation — project guide for Claude Code

COpresentation is COdesign's in-house pitch deck system (replaces Canva; repo and packages still use the old name `pm-deck`). PMs build client pitch decks
from brand templates, a curated **reference library** and AI research; decks are
responsive HTML presented from a link. Primary focus: **tech pitches** (web, apps,
e-commerce), with **design services** as optional add-ons.

## Repo layout (npm workspaces)

- `apps/web` — Next.js 15 (App Router, React 19, TS). Deck renderer, editor, dashboard, settings.
  - `components/deck/blocks/*` — one component per slide block (cover, brandHero, about, clientele,
    services, awards, caseStudy, caseGallery, brief, tone, whatWeBuild, features, feature, references, sitemap,
    workflow, techStack, budget, terms, contact). Registry in `blocks/index.ts`.
  - `components/deck/elements.tsx` — editable leaves: `T` (text), `Img`, `OptImg`, `Btn`, `Ico`, `Art`.
  - `components/deck/SlideView.tsx` — one slide: theme, working copy + autosave, edit bar, undo/redo, Ask AI.
  - **Editor layout** (CSS `63-editor-studio.css`, the last word on where things are; where older notes below differ, this wins):
    a bar across the window (`TopBar`, with Views → `/decks/:id/views`) · slides down the left (`SlideStrip`, vertical; its Grid covers list and
    canvas) · the canvas; under it the dock (`.stage-dock`): zoom at the left, "Ask AI" in the middle (`.ask-slot`, a portal from `AskAI`; a
    button until it is pressed), then notes and the bulk bar · one right panel (`SideSwitch`): "This slide" | "Whole deck". Both, and what is
    selected on the slide, are a few **tiles** with only the picked one's settings under them (`Tiles.tsx`: `Tiles` + `Tile`; a tile draws its own
    button up into the row; the last picked is remembered; CSS `67-editor-tiles.css`). This slide = colors always in sight (`MainSettings.tsx`
    `SceneColors` / `PageColors`), tiles Background, Headline, Layout, Cards, Style, Motion; while something is selected only its settings show
    (`SelectionSwitch`, a button goes back to the slide's). Whole deck = the `DECK_TABS` (`DeckSettings.tsx`; still `.deck-drawer`). A new group of
    settings = a `Tile`, never a list of closed lines. There is no rail or left drawer any more. `reveal()` picks the side and
    `flashSetting` presses the tile that holds a setting. Picking a background makes the slide Immersive; "Plain" takes that back. Below 1300px the panel floats
    and starts closed, and the slide list is slimmer.
  - `components/deck/DeckEditor.tsx` — the editor, wiring its parts in `components/deck/editor/`: `useDeckStore` (load,
    autosave, merge, restore), `useSlideOps` (slide changes), `useCanvasZoom`, `usePresentMode`, `useDeckExport` (HTML /
    PDF), `TopBar` (+ `DeckTitle`, `SaveState`), `PresentScreen`, `SpeakerNotes`, `CanvasControls`, `searchItems`
    (Ctrl+K list), `reveal.ts`, `usePhone`. New editor logic goes in a file there, not back into DeckEditor. The editor:
    canvas + `SlideStrip.tsx` (filmstrip: drag reorder, menu; arrows at either end show when the pointer nears that edge, hold a dragged
    slide over one to scroll) and the
    right inspector (`SlidePanel` in `ControlPanel.tsx`: one scroll, no tabs: slide header, Appearance (label-left
    `InlineRow`s with dropdowns), Layout + Cards, Background (scene tiles, color, every slider); section titles stay
    pinned, sliders are one line in side panels). Deck-wide settings = `DeckSettings.tsx` (Brand · Look · Fonts · Motion · Audience · Work =
    `DECK_TABS`; the open group is remembered in localStorage `co-deck-tab`). **Settings search**: Ctrl/Cmd+K or the top
    bar's search button = `SettingsSearch.tsx` (`SETTINGS` lists every setting with its place + `data-setting` id,
    from `settingId(label)` in controls.tsx; plus editor actions). `reveal(place)` in DeckEditor opens the drawer tab or
    the inspector, scrolls the `[data-setting]` into view and flashes it (`.is-found`); clicking the slide background
    reveals the scene (`SlideView onBackgroundSelect`). A new setting worth finding: give its row a label (or
    `data-setting`) and add it to `SETTINGS`. **One bar** (`TopBar.tsx`, CSS "EDITOR · ONE BAR", `57-editor-topbar.css`): a slim flat line, no box: back,
    title (click to rename in place, `DeckTitle`; who made it is in the tooltip), save state (just a check when saved), review, people ·
    the canvas tools (`.topbar-tools`, a portal from EditBar) · search, comments, "⋯" (generate again, version history,
    downloads, presenter view, find, shortcuts, light/dark), Share, Present. Something used now and then goes in "⋯", not on
    the bar. The slide panel has its own toggle (`.panel-hide` in its pinned header); hidden, `.panel-tab` on the canvas's
    right edge brings it back. `AddSlideDialog.tsx` (`slideTemplates.ts`),
    `HistoryDrawer.tsx` (versions). Hovering the gap between two thumbnails shows + (blank slide or a template, at
    that spot). Block `blank` (`blankSlide()` in shared) = an empty canvas of free elements. `Thumb.tsx` = the real SlideView scaled from 1280×720 (`still`: no WebGL).
    Look = "clean pro" (globals.css "EDITOR · CLEAN PRO" near the end: it overrides the older "NEUTRAL BLOCKS"
    and "FLOATING ISLANDS" sections above it): each side panel is one flat surface (class `panel-blocks`) whose sections
    (`Section` in ControlPanel = a `.psec`, collapsible) sit under small uppercase labels, split by hairlines; `Group` = a
    titled group inside one; a `Row` hint is a tooltip on its label (title), not a line of text. Selected = a quiet gray
    fill (`--sel-fill`), edit-bar tools are ghost buttons; `--ui-primary` (white / charcoal) only for primary actions (Present,
    `.primary-btn`), switches and focus; the canvas selection frame is `--ui-select`. Rail, drawer, search and sliders
    are styled in "EDITOR · FRONTLINE"; every dropdown (`select.field`) and slider (`.ui-range`) in
    "CONTROLS · PRO" at the very end (the deck drawer's panes are restyled in "DECK PANE · CLEAN": translucent wells, ghost buttons, grouped
    lists split by hairlines, transition tiles = slide A → B) (over the older "SELECTS"): plain and neutral, no gradients / glow / blur: flat
    bordered field + one chevron, a solid list with a plain check (`appearance: base-select` browsers); thin track,
    fill in the text color, small white handle; `--ui-primary` only for keyboard focus. The top bar sits over the canvas column only (inside `.stage-col`; labels drop by
    container query). The edit bar (`EditBar.tsx`) draws in three places, one React tree (shared state, handlers):
    the **middle of the top bar** (`.editbar-top`: Insert, Layers, rulers, undo / redo); the **floating bar** on the selection (`FloatBar.tsx`, `floatTools`: a portal
    into `.stage-frame`, placed every frame above the `.xf-box`, below it when there's no room, clamped to the canvas,
    hidden while dragging / resizing / rotating / drawing a selection box; pop-ups open upward when it sits low and
    shift left to stay on the canvas; it is also `.editbar`, so the same ghost buttons): per kind only the most used
    tools (text = `TextQuick`: font, size, color, bold, italic, align; while typing `RichControls`; picture = replace,
    crop, remove bg, mockup; crop mode = `CropControls`; shape, table, chart, embed, icon, line art = their own;
    card = item tools; several = `GroupControls`), then duplicate / delete and the panel button; and the right
    panel's **"Selected"** section (`paneTools`, a portal into `SlidePanel`'s `.sel-slot`, slot node passed
    DeckEditor → SlideView → EditBar): everything else (full text style, spacing, effects, flip, look, screens,
    adjust, the card it sits in, position, opacity, animate, link / show on / lock; background placement), the same
    controls drawn open by `PopInline` (`Pop` / `BoxControls` render as `.sel-group`s). The panel button calls
    `onMoreSettings` → opens the inspector and `showSection` scrolls "Selected" to the top. CSS "FLOATING BAR"
    (`48-float-bar.css`). A new tool: the bar if it's used all the time, otherwise `paneTools`.
    Backdrop: `StageAmbient.tsx` draws the current slide's background (scene still via `stillBackground`, else its page
    color) blurred behind the whole editor (fixed, z-index -1 in the isolated `.editor`), cross-faded on change; a
    theme veil (`--ambient-veil`) washes it pale in light / shades it deep in dark so the slide keeps its contrast
    (stronger when the slide's tone is the opposite of the editor's: `data-tone`). The canvas is a soft outline and the slide an artboard (hairline + 6px halo ring + shadow, readable on any slide color); rail, top bar, panels, filmstrip, edit bar are glass (`--glass` + `--glass-sheen`, `--glass-line`;
    CSS "AMBIENT + GLASS"): translucent only, since the backdrop is already blurred. Panels floating over the slide
    (narrow windows) go solid (`--glass-strong`). Sticky headings may use backdrop-filter (they hold no pop-ups). No backdrop-filter on islands (it would trap the dialogs opened inside them). Below 1440px the deck drawer floats over
    the canvas, below 1300px the right one too and starts closed; 761–960px the rail is icons only ("EDITOR ·
    TABLETS"); the slide on the canvas is never narrower than 720px (761–800px the canvas scrolls sideways).
    Slide type shows as a tag on each filmstrip thumbnail (`.strip-type`) and in the slide panel (Type).
  Below 760px the editor is `PhoneDeck.tsx`: the slides as 16:9 previews, tap = present from there, Share.
    Panels are 352px (320px below 1700px).
  - **Interface font**: Poppins, COdesign's own typeface (`--font-app`; 300 Home's headline, 400 text and page titles, 500 labels). The chrome
    sets `--font-ui` to it; `.slide` puts the slides' default text font back (Inter Tight), and `fontVars` overrides
    both per deck, so slides never change with the chrome's font.
  - **Light / dark** (`lib/theme.ts`; `ThemeSwitch` in `components/app/ThemeToggle.tsx` = System · Light · Dark, in the side
    nav and the editor's "⋯" menu; also in Ctrl+K): `<html data-theme>`, set before the first paint by `THEME_BOOT` in
    `app/layout.tsx`, which also follows OS changes live while on System. The choice is kept in localStorage (`co-theme`
    = light | dark; no key = System, the default); `useTheme()` = [theme shown, set choice, choice]. Chrome colors come only from the `:root` tokens (`--ui-*`; dark default,
    `[data-theme='light']` overrides): overlays `rgb(var(--tint) / a)`, the accent `--ui-accent` / `rgb(var(--hl) / a)`
    (white on dark, near-black on light), `--ui-primary` (the same) for switches and focus; blue is only the selection frame on a slide (`--ui-select`), shadows `calc(a * var(--shade))`. No glows. Slides, presenting, the
    presenter view and overlays on pictures keep fixed colors. New chrome CSS: use the tokens, never raw colors.
  - `components/deck/theme.ts` — per-slide colors (surface → bg/fg/card/accent, scene colors).
  - `components/deck/ImmersiveBackdrop.tsx` — live scenes: full-screen shaders: aurora, silk, mesh, drift (long-exposure
    hills in the wind), halo (glowing ring, distortable); in `sceneShaders.ts`: horizon (planet edge at sunrise), reeded (light behind ribbed glass),
    threads (fine flowing lines), tide (moonlit sea), blocks (a field of columns rising and falling), pulse (dot field with ripples). Each shader
    preset compiles only its own code; pixel ratio drops automatically on slow frames. The program around them = `sceneProgram.ts`. **Thumbnails, covers and the PDF** show one real frame of the scene (`sceneStill.ts`: one hidden WebGL canvas draws them in turn, pictures kept by look), so they match the slide. `scenes.ts` = picker list + CSS
    stills (thumbnails, picker tiles, no-WebGL fallback). A new scene: its name in `SCENE_NAMES` and words in `SCENE_GUIDE` (shared `deck.ts`;
    checks and Claude read these), the GLSL, a dark and a light still, `NOISE_LABEL` in ControlPanel. Never reuse a retired name (`OLD_SCENES`).
  - `components/deck/PresentStage.tsx` + `transitions.ts` — presenting (present mode, transition preview, client player):
    slide transitions (cut/fade/push/zoom; the retired dissolve/liquid/pixels/sort load as fade) and the continuous
    background (scenes drawn behind the slides; the same scene keeps running and blends its colors).
  - **Sign-in screen** (`components/app/SignInScreen.tsx`, used by `AuthGate` in `lib/auth.tsx` for signed out and "Reconnecting…"; CSS
    `61-sign-in.css`): the app's living light over the whole screen, a very large "Sign in" with the Google button, and `PointsCanvas.tsx` (points
    form the CO mark, a slide, a chart, an app; the pointer pushes them, a click = next shape; shapes = layers in a 160 × 100 box in `SHAPES`).
  - `components/controls.tsx` — Switch, CheckCard, Slider (shared UI controls).
  - **App pages** (`SideNav` + `.page` inside `.app`), all styled in `62-app-pages.css`: `app/page.tsx` = Home (paste the client's website → first
    draft; pick up where you left off; "Clients are reading" = `GET /client-reads`; recent decks) · `app/decks/page.tsx` = an index (`DeckIndex`, CSS `69-deck-index.css`: clients' names in a list, the cover of the one pointed at large beside it, small covers in the rows below 1180px; the pointed client steps in behind an arrow over a light without edges that slides from row to row, no box; the stage list `select.deck-stage` is drawn there too; tabs by stage,
    search, whose, sort, Import) · `app/decks/[id]/views` = Client views (`DeckViewsPage`: time per slide, readers, where it stands, next step from
    `lib/nextStep.ts`; `GET /decks/:id/views`) · Templates · Library (`LibraryHead`: Works, References, Logos, Mockups, each its own nav entry) · Brand (`/brand-kits`) ·
    Activity, Settings. `DeckCard` (Home) and `DeckIndex` show the real cover slide (`DeckCover`). Connect Claude (`/agents`) = the address beside `Wires`, a line from each connected agent into the CO mark. Every page has a layout of its own: don't give two pages the same card grid. The library pages (CSS `70-library-pages.css`): Works = `.folio`, a portfolio in uneven sizes · References = `RefWall`, sections at their own heights in columns · Logos = `.logo-wall`, one wall without cards · Mockups = `.photo-wall`, photos in full rows (`rowHeights`), names over them when pointed at · Client brands = `BrandBand`, tall bands of color, the one pointed at opens. Filter rows (`.tabs`, `.seg`, `.seg-mini`, `.side-tabs`, `.theme-switch`): the picked one's highlight slides over by itself (`GlidingHighlight`, one listener in `app/layout.tsx`); a new row only needs one of those classes. `ThemeKeeper` (`lib/theme.ts`, in `app/layout.tsx`) puts `data-theme` back when React redraws the page on load: keep it. `useColorLight(color)` = the light in one color. `useRoomLight(deck, slide)` lets the light take a slide's colors.
    **One design = black, white and light** (`64-light-depth.css`, the last word on the look of pages, editor and sign-in): the app has no
    color of its own, slides and clients bring it. White (black in light mode; `--ui-go`) = the one main action of a screen; what is picked = a
    soft fill (`--sel-fill`); no red, no blue. Pages stand straight on a living light, without boxes around cards; hairline lists; glass only
    on what floats (Home's field, the editor's islands, pop-ups). `AppLight.tsx` = one WebGL scene behind every page and the sign-in screen
    (`drift`, wind over hills: dark silk in dark mode, silver on white in light; bright on Home, low elsewhere); pointing at a deck lights it in that client's color (`setLight()` in
    `lib/appLight.ts`) and the cover leans to the pointer. In the editor the light is the slide's own (`StageAmbient`). Calm type: 14px text,
    weight 500 at most, 34px page titles, 38px controls. Radii 10 buttons and fields / 14 covers / 18 panels / 16 pop-ups.
    The sign is COdesign's own CO logo + the name (`ProductMark`): never a mark of the app's own. The nav is two tinted panels
    (`--nav-tint`): the pages above, theme and account below. On Home they have no fill: only the light. It lists every library page by name (Works, References, Logos, Mockups, Client brands) and Connect Claude: never hide one behind another page. Never raw colors. Widths: ≥ 1024px full nav · 761–1023px icon rail ·
    ≤ 760px a top bar. Grids use `minmax(0, 1fr)`.
  - **Quick draft** (`components/builder/QuickDraft.tsx`, `/decks/new?site=…`): reads the site, takes the brand color, researches, then writes the
    slides in the picked look; `?brief` and `?template=` open the step-by-step wizard
    (`Wizard.tsx`, CSS `65-new-deck.css`: step 1 = sentences to fill in beside the real cover, `ClientCover.tsx`; a floating bar with the steps).
  - **Stage** (`settings.stage` sent | won | lost, unset = draft; shared `deckStage()`): owned by the API. Saves and restores keep the stored one; only
    `PUT /decks/:id/stage` or the first share link (draft → sent) change it; copies, templates and client files don't carry it.
  - Styling: `app/globals.css` is only an index of `@import`s; the rules live in `app/styles/NN-name.css`, one file per
    section (one per section, e.g. `27-editor-clean-pro.css`, `43-slides-phones.css`), imported in order. "globals.css
    'SECTION'" below = the file of that section. Order matters: later files override earlier ones (the editor-look files
    oldest → newest), so restyle in the newest file that styles a thing. A new section = a new numbered file, added to
    the index in its place; never put rules back in globals.css. Slide sizes use container units (cqw/cqh).
  - `player/main.tsx` + `app/player/bundle/route.ts` + `lib/exportDeck.ts` — "Download for client": esbuild bundles a
    present-only player; the export inlines it, the fonts, images and a scrubbed deck (shown slides only, no research,
    brief or addedBy) into one offline HTML file. The sample deck is stubbed out of that bundle: keep it that way.
  - `components/deck/Player.tsx` — the present-only player (keys, swipe, click steps, full screen), shared by the client
    export (`player/main.tsx`) and share links (`app/p/[token]/page.tsx`, no sign-in: `AuthGate` skips `/p/`).
- `apps/api` — NestJS 11. Modules: `supabase` (global client, secret key), `mockups` (mockup library CRUD), `decks` (Supabase store, JSON-file
  fallback when Supabase isn't configured; first run imports `data/decks/*.json`), `assets` (image uploads →
  Storage bucket `assets`), `references` (library CRUD, Playwright screenshots, section pick + crop with sharp),
  `activity` (dashboard feed), `works` (works library CRUD), `collab` (brand kits, comments, share links + view stats, Unsplash proxy; needs
  Supabase, answers 503 otherwise), `ai` (Claude: edit-element, edit-slide, pickSection, `json()` structured outputs,
  `research()` with web search), `mcp` (Claude and other agents), `builder` (deck builder: site inspect, research jobs, generate jobs), `import` (HTML / PDF / zip → a deck), `jobs`
  (`JobsService`: long work in memory, polled at `/builder/jobs/:id`), `settings`.
- `supabase/migrations` — SQL, applied in order by `npm run db:migrate` (needs `SUPABASE_DB_URL`). Newer Supabase
  projects don't auto-grant table access: every new table needs an explicit `grant ... to service_role`.
- `packages/shared` — deck schema (`deck.ts`), helpers (`utils.ts`: getAt/setAt, visibleSlides,
  resolveLayer, color utils, `normalizeDeck` migration), sample deck (`sample.ts`).
  The web app imports its **source** (webpack alias); the API uses `dist` (`npm run build:shared`).

## Run

```bash
npm install
npm run dev:api   # :4000/api  (rebuilds shared first)
npm run dev:web   # :3000
```
npm run db:migrate                     # apply supabase/migrations
npm run browsers -w @pm-deck/api       # one-time: Chromium for reference screenshots
```
Env: `apps/api/.env` (ANTHROPIC_API_KEY, CLAUDE_MODEL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_DB_URL,
UNSPLASH_ACCESS_KEY for photo search),
`apps/web/.env.local` (NEXT_PUBLIC_API_URL, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY).
```
Reset the sample deck: delete `apps/api/data/decks/doreen-corporate.json` or `POST /api/decks/doreen-corporate/reset`.

## Deploy (production: https://presentations.co.design)

- **Push to `main` on GitLab deploys.** `.gitlab-ci.yml` runs on the group runner COBuilder (a shell executor: bash on
  that machine, tags `docker`/`build`; no `image:` / `services:`, no apk). `build` builds the root `Dockerfile` (one
  image for web + API, ~1.5 GB: build stage → production-only dependencies → node:22-slim + Chromium headless shell) with the `NEXT_PUBLIC_*` CI variables and pushes it to
  `registry.gitlab.com/codesigntheory/codeck/deck-builder:<sha>|latest`. `deploy` copies `deploy/docker-compose.yml`
  over SSH to `/www/COdeck` on 178.128.53.61 (user `codeck`: docker group, no sudo), writes `.env` (`TAG=<sha>`),
  pulls, `up -d`, then deletes this app's older images (keeps the current + previous one for rollback). Registry
  login and known hosts stay in the job's own folder (shared builder); the builder drops its copy after pushing.
- Server: `/www/COdeck/api.env` = the API's secrets (`WEB_ORIGIN=https://presentations.co.design`; not in git),
  `data/` = mounted API file store (empty with Supabase). Containers `codeck_web` (127.0.0.1:3030) and `codeck_api`
  (127.0.0.1:3031), memory-capped (448m / 640m): the server is shared with other projects and short of memory.
- Host nginx (`deploy/nginx.conf`, installed by the server admin) routes the domain: `/api/` → 3031, the rest → 3030;
  HTTPS by certbot. Supabase Auth allows `https://presentations.co.design/**` as a redirect URL.
- CI variables: `SSH_PRIVATE_KEY` (File), `SSH_KNOWN_HOSTS`, `SSH_HOST`, `SSH_USER`, `NEXT_PUBLIC_API_URL`,
  `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Logs: `ssh codeck@… 'cd /www/COdeck && docker compose logs'`.
- **Version**: the root `package.json` `"version"` (bump it for a release) + the build (`APP_BUILD` = the commit,
  passed by CI; "dev" locally) → `NEXT_PUBLIC_APP_VERSION` / `NEXT_PUBLIC_APP_BUILD` (next.config.mjs), shown
  bottom right on Home and Decks, after the last deck (`components/app/AppVersion.tsx`).

## Core concepts (keep these intact)

- **Deck → slides.** Each slide = one `block` + `content` JSON tree. Editable leaves are elements
  `{kind: text|image|button|icon|lineart}` addressed by **path** (`cards.1.title`). Editors and AI
  only ever replace one element at a path.
- **Text styles**: `TextElement.style` {scale, color, weight, italic, upper, font, align, gradient}.
  Size works through `--ts`; every text rule sets `--fs` and uses `calc(var(--fs) * var(--ts, 1))`.
  Gradient headings use `-webkit-text-fill-color` + `--tc` and need bottom padding (descenders).
  Shift+Enter = a line break in any text (Enter finishes typing); kept as "\n" in `value`, shown by `.t { white-space: pre-line }`.
- **Free placement (Canva-style, hybrid)**: the block layout is the base; any element may carry `box`
  {x, y (% of slide), w (% width), scale, rotate, z, opacity} on top of it (`cleanBox`/`withBox` in shared).
  `Transformer.tsx` draws the selection frame (move / resize / rotate, snap guides); click selects + drags,
  double-click types; dragging from an empty spot draws a selection box (`dragSelect` in SlideView: everything it touches,
  as whole blocks: a card rather than the texts inside it; Shift adds; the slide has no browser text highlighting
  while editing, only inside the text being typed); double-click a text box's side handle / edge = width fits the text (Figma auto width, `fitWidth`:
  max-content width, text kept in place). Boxes apply only at slide widths ≥ 720px (container query; `BOX_MIN_WIDTH`), narrower
  slides reflow and ignore them. Edits keep an undo/redo history per slide draft. A pointerdown outside the slide (not in edit bar, Ask AI, rulers,
  panels, dialogs, menus) clears the selection, the background's too. AI edits must keep `box`.
  Whole cards / items (anything a block draws with `cardProps`: cards, awards, tech items, service columns, stats,
  sitemap columns, workflow phases) are selectable too: `data-path` = the item path, box on the item as `_box`
  (`ITEM_BOX_KEY`, CSS via `data-ib` tokens), framed like a shape (w + h); the frame lets clicks through to the texts
  inside. Duplicated items drop `_box`.
  Slide panel → Layout → "Reset positions" drops every template element's box (free / locked ones stay).
  Dragging snaps to other elements' edges/centers, slide margins and a 24×12 grid; a drop onto another element
  slides to the nearest free spot (`freeSpot`; Alt = overlap on purpose, overlaps the template already has are kept).
- **Granular editing** (`packages/shared/src/edit.ts`, edit bar + `SlideView` `EditActions`): items (cards, steps…)
  duplicate / remove / reorder (`itemLevels`, Ctrl+D); any element can be switched off (`hidden`, a ghost in the editor,
  removed from the client export; Delete on a template element); free elements live in content key `_free`
  (`FREE_KEY`; Insert menu `insert.ts`: text, image, icon, shapes rect/circle/pill/line = `ShapeElement`, placed from the
  slide's top-left by `box`, `box.h` for height; double-click an empty spot = new text there). A shape takes text
  (double-click it; `ShapeElement.text`, rendered by `T inner`). Shift-click multi-select (align / distribute / move /
  style together); opacity: edit bar "Opacity" (any element, cards, several at once; keys 1–9 / 0, `EditActions.opacity`,
  stored as `box.opacity` / the item's `_box`, applies at every slide width); copy / paste style (Ctrl+Alt+C / V); one text role's style on the slide or the whole deck
  (`styleAllText`). Ctrl+C / X / V (document copy/cut/paste events, not while typing): elements paste as free elements
  at the spot they had, on any slide or deck (module clip in `SlideView`); a card pastes into same-field cards
  (`appendItem`); outside text → text box, outside picture → uploaded image. Filmstrip menu: Copy slide / Paste slide
  after (works across decks; the copy drops `workId`). Per element: `anim` (with the slide or on click: present mode and the player reveal `slideSteps`
  before changing slide), `link` (URL or `#slide:<id>`), `show` desktop|phone, `lock` (pm = anyone unlocks; admin =
  brand lock, enforced on save/restore by `enforceAdminLocks`), image `fx`, text `tracking`/`leading`/`measure`.
  Cards: `slide.cards` (`CardStyle`, Cards panel) + per item `_card` (`CARD_KEY`), drawn by `cards.ts` (`data-cs` tokens:
  only what is set overrides the template). AI edits go through `keepMeta` (box, anim, link, lock… stay).
  Ask AI = `AskAI.tsx`, a field always under the canvas (portal into `.ask-slot`), in the app's light / dark (`--ask-*`): ideas and the reach
  chips over it while it is in use. Shut (a button) until pressed or called from the toolbar; it shuts again when left empty, on Esc and when done.
  The AI has four shades, `--ai-1…4` (blue, violet, pink, amber; deeper on light), used for everything it does: the pill's turning
  ring, its glow (`.ask-ai-glow`) and sparkle, the element being rewritten (`.is-ai-working`), the slide's edge
  (`.ai-slide-working`), working thumbnails and the deck progress (`--ai-flow`, `--ai-band`). All of it is in CSS "ASK AI" (`33-ask-ai.css`; gradients with
  `--ai-angle` are declared on the animating elements themselves) (portal into `.stage-frame`). **One Ask AI
  button for everything**: opened, chips say what it changes (`AskScope`: selection | slide | picked (the slides picked in
  the filmstrip) | deck). The selected element: `ask` → `/ai/edit-element`; several: `askSelection`;
  the whole slide (`askSlide` → `POST /ai/edit-slide`): the slide's visible,
  unlocked elements by path go along (not automatic `{token}` texts); Claude answers `{edits: [{path, element}], note?}` (texts: words and a safe `style` subset, `cleanStyle`; `note` = what it
  couldn't do), and may carry `slide` (page color, style, scene, transition…: `answerPatch` → `onAiPatch`) and `move` (free elements), each
  checked by the same `validate()` as one element; applied with `keepMeta` as one undo step. Glow: `ctx.ai.paths`.
  Ask AI on a slide can also make **interactive elements** on any slide: the answer may carry `build` [{prompt, box %}]
  (≤ 2; Claude places them from `layout` = each element's box in % measured in the editor, over what they replace),
  `hidden` (paths switched off for them) and `rebuild` [{path, prompt}] (change a widget). The editor drops a
  "Claude is building it…" placeholder (`buildingDoc`, id in its first line, `BUILDING` set; stale ones are removed
  when a slide opens) and builds each with its own `POST /ai/widget` (effort medium, ~20–60 s), so no request is long.
  Shared parts (context, applying an answer, placeholders, `askSlideAway` for a slide that isn't open) = `lib/askAi.ts`.
  **Whole deck / picked slides** (`editor/useDeckAi.ts`, `POST /ai/edit-deck`, shared `deckAi.ts`): Claude sees
  `deckOutline(deck)` and answers a `DeckPlan` (client name, theme, looks, text styles, find → replace, show / hide, order,
  new slides, and an instruction per slide that needs rewriting); `cleanDeckPlan` checks it, a version "Before Ask AI: …" is
  saved, `applyDeckPlan` does the direct parts, then the slide edits run 3 at a time. `DeckBar` shows progress, Stop, Undo
  (`useDeckUndo`: only the slides the run touched).
- **Bulk edit**: Ctrl / Shift-click (or the checkbox that takes the slide number's place on hover) picks slides in the filmstrip and the grid; `editor/BulkBar.tsx`
  changes page color, accent, style, transition, text size / weight / color by role, show, duplicate, delete, move, or
  opens Ask AI on them. Setting changes on a slide go through `patched()` (`editor/patched.ts`): on a fixed page a new page
  color hides its picture and turns its blacks / whites (`flipPage`) and demos (`WidgetElement.invert`). CSS `56-ask-ai-bulk.css`.
  "Use this background on all slides" (`withBackground` in `editor/patched.ts`) copies the background as it shows to every
  slide of any type: scene and its color, page color, page picture, and the style that draws it (scenes need Immersive);
  texts and accents stay. The soft glow follows the scene's own color, else the accent (`glowBrand` in theme.ts).
- **Widget data**: a widget that keeps its content in `<script type="application/json" id="data">` (shared
  `widget-data.ts`; `WIDGET_RULES` asks for it) gets a form in the panel (`WidgetForm`), is renamed / translated / priced
  like text, and Ask AI edits its data without rewriting the code.
- **Template decorations** (`packages/shared/src/decor.ts`): what a block used to draw in code is an element under
  content key `deco` (`DECO_KEY`): logo slots (`Mark`, image; empty src = the template's CO / client lockup, resized by
  scale), rules / dashes / dots (`DecoShape`, shape; CSS look until a fill is set), fixed labels and table headings, item
  numbers and the footer (`deco.footLabel`, `deco.footNum`). `decorDefaults(block)` lists them; `SlideView` renders and
  edits `withDecor(content)` and saves `stripDecor(...)` (untouched decorations are never stored). Texts may hold
  `{tokens}` filled at render (`fillTokens`; ctx.vars {client, n}, `T vars` e.g. {i}, budget {currency} {vat}
  {subtotal} {total}); typing the same text back keeps the token. A new decoration = a default in `BY_BLOCK` + the block
  drawing it with `T` / `Mark` / `DecoShape` / `Ico` at `deco.<key>`. The client export keeps `deco` as stored.
- **Phones** (narrow slides < 720px: share links, the client player, presenting on a phone): the base reflow is
  "narrow slides (phones, portrait)"; "SLIDES · PHONES" (end of globals.css) fixes tall screens: free elements stack
  in reading order (`--bord` from the box) and keep their side (`bx-center` / `bx-right` from `boxProps`), a blank
  slide centers them, case galleries stack whole pictures, a lone picture gets a blurred copy behind it
  (`NarrowBlur` in blocks/works.tsx), case covers bleed / full / image reflow, sitemap two columns. The content
  column scrolls when taller than the screen. A new block: check it at 390 × 844 in the share-link player.
- **Layouts**: `layouts.ts` lists each block's variants (first = the block's own CSS); the slide carries
  `layout-<variant>` and the variants live in globals.css "SLIDE LAYOUTS" (≥ 720px only, before the card-look rules so
  a PM's card style still wins). Awards in Minimal mode (deck setting) ignore the slide layout; the panel says so.
- **Brand colors**: `deck.theme.brand` {primary, secondary?, neutral?} (Brand tab); `deckPalette(deck)` (shared utils) = those +
  the brand kit's colors, the swatches of every color picker. The Brand tab's logo stage previews the logo as uploaded / on a
  dark / on a light slide (preview only).
- **Fonts**: `packages/shared/src/fonts.ts` = the font library (`FONTS`, 20 bundled @fontsource fonts (Archivo with its width axis, `wdth.css`), imported in
  `app/layout.tsx`; nothing loads from a font CDN). `TextStyle.font` = 'display' | 'body' (the deck's heading / text
  font) or a library id; `deck.theme.fonts` {display, body} sets `--font-display` / `--font-ui` on each slide
  (`fontVars` in theme.ts). `FontSelect` (controls.tsx) draws each option in its own font. Fonts tab → Pairings (`FONT_PAIRS` in ControlPanel) sets both at once. The client export inlines
  only the library fonts the deck uses (latin subset, read from the app's loaded stylesheets); Poppins / Inter Tight
  are in `player/fonts.css`.
- **Shapes**: `SHAPE_KINDS` (rect, circle, pill, line, arch, leaf, blob = rounded CSS boxes; triangle, diamond, star,
  arrow, hexagon… = `SHAPE_POINTS` polygons drawn in SVG). `ShapeElement.image` = a picture clipped to the shape:
  drag a picture (or drop a file) onto a shape → "Clip to shape" offer; shape bar: zoom / focus / Take out. A file
  dropped on a picture replaces it; empty frameless pictures are a plain box in the editor and hidden for the
  audience. The API moves data-URL pictures (images and shape pictures) to Storage on save.
- **Photo device scenes**: `packages/shared/src/mockups.ts` `DEVICE_SCENES` (photo with the screen cut out to
  transparent, in `apps/web/public/mockups/*.webp`, + screen quad and ratio). Frame value `scene:<id>`; `SceneMockup`
  in `Mockup.tsx` warps the picture onto the quad (matrix3d from the measured frame size) behind the photo. The client
  export inlines used scene photos as `window.__MOCKUPS`. To add one: a photo with a transparent screen + its corner
  points (fractions of the photo) in `DEVICE_SCENES`.
  **Mockup library** (`/mockups`, table `mockups`, migration 0009, `apps/api/src/mockups`): PMs upload a PNG/WebP with
  a see-through screen; `findScreen` (`lib/mockups.ts`) finds it (largest inner transparent area → corners, sides
  refined by line fits so rounded phone screens and camera cut-outs don't skew it); A photo without a see-through screen (any PNG / WebP / JPEG): `POST /ai/find-screen`
  (`AiService.findScreen`, Claude vision, corners in pixels of a ≤1568 px copy) → `snapScreen` snaps each side to the
  screen's edge (innermost strong edge, line agreed by most points) → saved with the screen erased (`eraseScreen`,
  rounded per device, through the corners' perspective). **Several screens** (a laptop + a phone): `findScreens` /
  the AI return every screen; screen 1 = the scene's own quad/screen/device, the others `DeviceScene.more`
  (`SceneScreen[]`, ≤ `MAX_SCENE_SCREENS`, column `more`, migration 0011; `sceneScreens()` lists all). On a slide
  screen 1 shows `el.src`, screen n+1 `ImageElement.screens[n]` (`ScreenPicture`; empty = repeats screen 1): edit bar
  "Screens", or drop a file onto that screen (`.scene-screen[data-screen]`). `MockupEditor.tsx` = screen chips, drag /
  nudge corners, Turn, device + `SCREEN_SHAPES` per screen, live preview. A picture using one stores a copy in `ImageElement.mockup`
  (`sceneCopy`); `sceneOf(frame, el.mockup)` resolves built-ins first. Deleting from the library never breaks a deck.
  `ImageElement.mockupLook` (`MockupLook`, `cleanMockupLook`, presets `MOCKUP_LOOKS`; edit bar "Look"): edge fade
  (CSS mask: sides / edges / round), frame shape (photo covers it), zoom + focus, photo brightness (screen keeps its own).
  Flip: `ImageElement.flipX / flipY` (`flipped()`, edit bar buttons, Shift+H / Shift+V): a plain picture mirrors itself;
  a photo mockup mirrors the device photo and its quad (re-ordered), the picture on the screen stays readable.
- **Rulers & guides** (`Rulers.tsx`): edit bar ruler button or Shift+R. Rulers in slide px (1280 × 720) along the
  canvas's top / left edges, selection extent + pointer marked; drag out of a ruler = guide (Shift = 10 px steps), drag it back =
  removed. Moving snaps to guides (`rulerGuides` on Transformer). On/off + guides per deck in localStorage (shared by
  all its slides, not saved in the deck). The rulers are a portal into `.stage-frame`, along the canvas's top / left
  edges over its 24px padding (scale follows the slide's place and size every frame), so toggling them never moves the slide.
- **Image crop**: `ImageElement.crop` {x, y (focus 0–1), zoom ≥ 1}: the picture fills its layout frame (cover) and
  zooms around the focus point (`cropStyle` in `Mockup.tsx`, plain CSS so exports match). `CropOverlay.tsx` = crop
  mode (drag to move, wheel or a corner handle to zoom (opposite corner stays), faded overflow, thirds); keys in
  SlideView: arrows move 1% (Shift 10%), + / − zoom, 0 resets; edit bar `CropControls`: zoom slider ± buttons and exact %,
  X / Y %, Position pop-up (9 points, zoom steps). A new picture clears the crop.
- **Add image** buttons (`OptImg` "+ Logo" / "+ Award image", empty gallery slots) open the file picker straight away
  (`pickImage` + `imageSrc` in lib/images.ts: Storage upload, inline data URL without it).
- **Rich text**: `TextElement.rich` = limited HTML for part-of-text formatting (b/i/u/s/mark/br + span color /
  background), always passed through `sanitizeRich` (`packages/shared/src/rich.ts`, no DOM). `value` stays the
  plain text everyone else reads/writes; `richFor()` ignores `rich` once its text no longer equals `value`.
- **Look**: layers Regular / Premium / Immersive (combinable); slide `style` auto|layer.
  Per slide: `surface` deck|dark|light|brand|custom(+surfaceColor) — text contrast is automatic;
  `accent` neutral|brand; `scene` {preset (`SCENE_NAMES`), grain, noise, speed, intensity, mouse,
  x/y/zoom (placement: click an empty spot of the slide to select the background, drag / wheel; applied in the shader
  as `uOffset`/`uZoom`, CSS transform for stills), color (own scene color; unset = from the accent)}.
  Light pages have their own look: `lightScene()` / `PEARL` in theme.ts (a luminous tint + a deep, saturated tone, not
  colors mixed toward white), `pageLight()` in the shaders (white sheen, color in the shadows) and `lightStill()` in scenes.ts.
  AI picks presets/colors only — never writes shader code.
  **Custom scenes**: preset `custom` + `scene.custom` = id in `deck.theme.scenes` (`CustomScene` {id, name, html},
  ≤ `CUSTOM_SCENE_MAX`; "Your own" tile → `SceneCodeDialog.tsx`: paste / upload .html, or describe it → `POST /ai/scene`
  (`AiService.scene`: Claude writes self-contained HTML on the scene API, or changes the current code; Undo), live preview;
  "Copy prompt" = `scenePrompt()` in CustomBackdrop.tsx, the same rules + the slide's colors for the PM's own AI: keep it in step with `SCENE_SYSTEM`). `CustomBackdrop.tsx`
  runs the HTML in `<iframe sandbox="allow-scripts" srcdoc>` (opaque origin, no clicks); a boot script gives it
  `window.scene` (colors, sliders, pointer, `rgb()`), a `scene` event and `--scene-a/b/bg`, updated by postMessage.
  Thumbnails use a CSS still; a missing scene draws as aurora; `deckSummary` blanks the html; the export keeps used ones. `mouse` = pointer response. Retired presets (orbs, arc,
  contours, halftone, beams, chrome, particles, glass, terrain, fluid) load as the closest current one (`normalizeDeck`).
- **Line art**: `LineArtElement` {name: one of `LINEART_NAMES` (33 built-ins drawn in `LineArt.tsx`, 200×200, layered
  compositions from helpers R / C / E / SPARK / GEAR; each part has a tone: line, soft, accent, dash, glass (a near-solid
  panel in the slide's color: `panel()` = glass + outline), tint (accent wash), dot (glowing accent dot); CSS "line art
  tones"; lines draw in on premium slides, the rest fade in; labels `LINEART_LABELS`; no orbit circle), art?: `CustomArt`}. Insert → Line art adds one. Selecting one opens its options in the
  right panel (SlideView `onArtSelect` → DeckEditor `artSel` → SlidePanel section "Line art" = `LineArtPanel.tsx`; the floating
  bar only has a button naming the drawing that reveals it): picture grid (built-ins + `deck.theme.arts`) + "Make your own…" (`LineArtDialog.tsx`: describe → `POST
  /ai/lineart` (`AiService.lineArt`, system `LINEART_RULES`), paste / upload SVG, Copy prompt = `lineArtPrompt()`). Own
  drawings are stored as path data only (shared `lineart.ts`: `parseArtSvg` turns any SVG's path / line / polyline / polygon /
  rect / circle / ellipse into `{d, tone}` (class="soft|dash|glass|tint|dot|accent"; filled shapes → glass / tint), `cleanPathData` allows commands + numbers only; `artSvg` back to SVG); the element
  keeps a copy (`art`) so it travels with copy / paste and the export; own colors per drawing: `LineArtElement.colors` {line, accent} (hex) and `weight` (0.5–3, `--la-w`), set in the
  panel's `ArtColors`; unset = the deck default `deck.theme.artColors` (Look tab, same `ArtLookControls`), else the slide's; line weight follows the viewBox (`--la-k`).
- **Transitions**: `deck.theme.transition` {kind, duration, continuous}; `slide.transition` overrides the kind.
- **Audience settings**: relationship new|existing|retainer → presets for intro
  (long = brandHero + about, short = brandHero, custom, off), clientele, awards.
  Clientele slide (editor-only pills on the slide, stored in content like `logoStyle`): `logoSize` (0.5–2, CSS
  `--logo-k` scales logos, names and tiles) and `logoGroups` = 'together' (deck shows both: one wall, no group labels;
  paths stay `international.i` / `local.i`, + Add client adds to international). The wall shows logos, never names: a client without a logo is an "+ Add logo"
  tile in the editor and is left out for the audience. COdesign's own clients have built-in logos (shared
  `clientLogos.ts` + `apps/web/public/clients/`, a light and a dark version each, linked with ids `client:<slug>`);
  `normalizeDeck` gives them to older decks that named those clients in type. Services tech|design
  toggle service-specific slides. The teams are called **Tech and Creative** everywhere people read it; `'design'` is only the stored value.
- **References**: items carry url, siteName, siteType, section, service, addedBy, tier
  (primary on slide; secondary/tertiary in the "More references" drawer). Slide refs are built by `refContent()`
  (`packages/shared/src/refs.ts`): text site/section/why (library notes) + image, plus `shot` (full-page screenshot),
  `box` (the section on it) and `anchor` (section heading for `liveUrl`'s `#:~:text=` link). Block in
  `blocks/references.tsx`: layouts grid / showcase (labelled Spotlight) / list / focus (One at a time) / mood
  (Moodboard); `slide.layout.refs` (`RefDisplay`: frame, columns, site, why, viewer, live). "See it on the page" =
  `RefViewer` inside the slide (full page, section highlighted; Esc closes only the viewer). Old slide refs get
  why/shot/box fetched once when opened in the editor. Library page: search, one Filter button (`RefFilters`: every filter in a
  pop-up, a chip per active one), "New reference" = `NewReferenceDialog`; cards show name, stars, one line. Library: a PM can upload their own picture
  (`PUT /references/:id/image`, `custom_image`, migration 0008; recapture keeps it) or go back to the automatic one
  (`DELETE`).
- **Sign-in & roles**: the web app signs in with Google through Supabase Auth (`lib/session.ts` = browser client,
  PKCE; `lib/auth.tsx` = `AuthGate` around the app + `useAuth().can(role)`) and sends the access token to the API.
  `apps/api/src/auth` checks it on **every** route (global guard): the email must be in `ALLOWED_EMAIL_DOMAINS`;
  the role comes from table `profiles` (migration 0006), created on first sign-in (`ADMIN_EMAILS` → admin, others
  `DEFAULT_ROLE`, pm). Default rights: GET needs viewer, anything else pm; `@MinRole('admin')` for people/settings,
  `@Public()` to opt out. `@Actor()` = the signed-in person's name. Viewers get read-only screens (no panels,
  strip actions, new/edit buttons). Admins change roles in Settings → People; the last Admin can't be demoted.
  Without Supabase configured, sign-in is off and everyone is a local admin. The client player has no sign-in
  (the session module is stubbed out of its bundle, like the sample deck).
- **Presenting & output**: `Slide.notes` (Speaker notes bar under the canvas) and `PresenterView.tsx` (a popup window,
  React portal + `lib/popup.ts` copying the styles: timer, current / next slide, notes; keys in it drive the deck).
  PDF = `PrintDeck.tsx`: every shown slide as a 1280×720 page in a popup, then the browser's print (grain is hidden
  in print: blend modes made Chrome rasterize every page). `clientDeck()` (shared `client.ts`) scrubs a deck for the
  client (export and share links): no notes, sections, review, brand kit, research, hidden elements.
- **Editor tools**: Find & replace (`FindReplace.tsx`, shared `find.ts`: texts, buttons, shape texts, keeps `rich`),
  shortcuts sheet (`?`, `ShortcutsSheet.tsx`), canvas zoom (Ctrl+wheel / Ctrl ± 0, `.stage-scroll`), layers popover
  (edit bar: order, hide, lock; drag a row to restack = `EditActions.layerOrder`: the fewest `box.z` changes, ties draw in
  slide order), grouping (`BaseElement.group` id; Ctrl+G / Ctrl+Shift+G, `groupMembers`/`setGroup`;
  clicking a member selects the group), filmstrip grid view + sections (`Slide.section` starts a named section).
  Right-click on the canvas (`CanvasMenu.tsx`, entries built in `SlideView` `menuEntries`): the element / card / selection
  under the pointer (edit text, crop, cut/copy/paste, duplicate, style, order, group, lock, hide, delete) or the empty slide
  (paste, add text / picture there, background, undo/redo, rulers). The browser's own menu stays while typing.
- **Interactive HTML** (`WidgetElement` {html, name, width}, `Widget.tsx`, CSS `53-widgets.css`): one self-contained
  document in `<iframe sandbox="allow-scripts" srcdoc>` (opaque origin; keep it so), laid out at `width` px and
  scaled into its box (like `PageEmbed`). A boot script (`widgetDoc`) takes fonts and passes the presenter's keys
  (arrows, page keys, space, Escape) back as `co-key` messages: `Widget` re-dispatches them on `document` when presenting. Fonts:
  `lib/widgetFonts.ts` reads the page's own @font-face rules for the families the HTML names, fetches the files and
  posts the bytes (`co-fonts`, FontFace API inside): widgets never load from a font CDN. Editor: a shield keeps it
  selectable; double-click (also on the selection frame) = "typing" state = try it in place; thumbnails run it but take
  no clicks. The frame's `color-scheme` follows the HTML's (else an opaque backdrop). Insert → Interactive and the bar's
  "Edit code" = `WidgetDialog.tsx` (describe it → `POST /ai/widget` (`AiService.widget`, rules `WIDGET_RULES`, the slide's
  look and laid-out size sent along; Undo), paste / upload, Copy prompt = `widgetPrompt()`, live preview at the real size on
  the slide's color, ≤ `WIDGET_HTML_MAX`). Ask AI leaves widgets alone.
  **Built-in widgets** (shared `widgets.ts`): pricing calculator, stepper, compare toggle, option switcher =
  `WidgetElement.preset` {kind, data} (`cleanPreset`); `presetHtml(preset, look)` makes the document at render time in
  the slide's colors and fonts (`widgetLook` in Widget.tsx), so they follow restyles. Data edited in the panel
  ("Selected", `WidgetData.tsx`: fields commit on blur); floating bar Edit / Code (Code turns it into plain HTML).
  Insert → Interactive row, and Add slide → "Interactive · built in" (a heading + the widget, `interactiveSlide`).
- **More elements** (free elements, Insert menu): `TableElement` (cells typed in place, Tab adds rows; looks),
  `ChartElement` (column/bar/line/area/pie/donut SVG, data grid + paste from a spreadsheet), `EmbedElement`
  (`embedInfo()` in shared `embed.ts`: YouTube nocookie, Vimeo, Loom, Figma, video files, any page; poster in the
  editor, live iframe only when presenting), QR codes (`ImageElement.qr`, drawn by `lib/qr.ts` as SVG),
  photos from Unsplash (`StockPhotos.tsx`; API `/stock/*` holds the key, reports downloads, credit goes in `alt`).
  **Prototypes** (work already made for the client, shown live): an `EmbedElement` that is a page (`isPageElement`:
  Figma, any website, or `site` = an uploaded HTML design) is drawn by `PageEmbed.tsx`: the page laid out at
  `viewport` px (default from the device: `pageViewport`) and scaled into a `Mockup` device (`frame` / photo scene
  `mockup`, `Mockup content=`); the editor and thumbnails show `poster` (a still taken by `POST /sites/still`,
  Playwright, public hosts only); presenting shows the still + "Try it" (`start` 'click', default when there is a
  poster) or the live page (`'live'`), and a full-screen `PageOverlay` (Esc closes it only). Insert → Prototype =
  `PageDialog.tsx`; floating bar = `PageControls.tsx` (source, device, picture, preview); "When presenting" in the
  panel. Add slide → Client pitch → "Prototype" (`prototypeSlide()`). **Uploaded designs**: API `sites` module
  (`POST /sites`, raw body + `X-File-Name`; a .zip (fflate, single top folder stripped, junk dropped) or one .html,
  ≤ 28 MB / 120 MB unzipped / 3000 files) stored in the `assets` bucket under `sites/<id>/` or `data/sites/<id>`;
  `GET /sites/:id/*` is public and served with `Content-Security-Policy: sandbox allow-scripts …` (an opaque origin
  even opened in a tab) and the iframe has no `allow-same-origin`: an upload can't reach the app, the API or anyone's
  sign-in. Keep both. `embedOf(el, apiBase())` resolves the URL; the client export sets `window.__API_URL`
  (`lib/apiBase.ts`) so exported decks still load uploaded designs. CSS "PAGE EMBED" (`49-page-embed.css`).
  `sizedByBox(el)` = resized by w + h. Text effects: `TextStyle` shadow / outline / hollow / highlight (an outline a template draws in CSS, e.g. the
  divider's Outline number, is read off the page by `TextEffects` and taken over as the text's own on change).
  Background removal: `lib/bgRemove.ts` runs @imgly/background-removal in the browser (AGPL; model fetched from
  IMG.LY's CDN on first use), loaded by dynamic import and stubbed out of the player bundle. While it runs,
  `CutProgress.tsx` overlays the picture (model download %, then processing; then a checkerboard reveal wipe).
- **Team** (`packages/shared/src/collab.ts`, API `collab`, migration 0010): brand kits (`/brand-kits`, table
  `brand_kits`; Deck panel → Brand kit applies colors, fonts, logo via `applyKit`, `theme.brandKit` feeds the color
  pickers); comments (`Collab.tsx`: comment mode = pins on the slide (x/y %) + thread panel, replies, resolve,
  @mentions from `GET /team`); review status `settings.review` (draft → review → approved / changes, top bar);
  share links (`share_links`, `/p/<token>`, one per audience; `ShareDialog`, CSS `71-share.css`: the real cover beside the links; the page reports slide time to
  `POST /share/:token/views` → `add_share_view`; Share → Stats). Live editing: `useDeckLive` = Supabase Realtime
  channel `deck:<id>` (presence avatars, "also on this slide", a `saved` broadcast; no deck content goes over it).
  A teammate's save is pulled when idle, otherwise merged before our next save (`mergeDecks`: 3-way, per slide).
- **Logo library** (`packages/shared/src/logos.ts`, API `logos` module, table `logos` = migration 0013, page `/logos`,
  `components/logos/`, CSS `54-logos.css`): a client logo with a version for light pages (`onLight`) and one for dark (`onDark`; "Make the
  white version" = `whiteVersion()` in lib/logos.ts for see-through logos), industry, local / international, tags.
  A deck picture links to one: `ImageElement.logo` (`LogoLink`, a copy) + `src` = the light version; `linkedLogo(el)`
  is the link only while `src` is still the library copy (any other picture ends it). `Img` shows the version for the
  slide's tone (no dark one on a dark slide: the light one in white, `.is-logo-white`). The API refreshes the copies
  whenever it serves a deck (`DecksService.get` → `LogosService.refresh`), so a fix reaches every deck, share link
  and export; deleted logos keep their last copy. Picked from the picture tools ("Client logo (logo library)") and the
  Clientele slide ("+ From library", `LogoPicker`, several at once, by scope); the deck builder fills Clientele from
  the library, the prospect's industry first (`withLibraryClients`). Needs Supabase (503 otherwise).
- **Slide types & templates** (`packages/shared/src/templates.ts`): every slide has a type, title | section | body |
  closing (`Slide.type`, unset = from the block: cover = title, divider = section, contact = closing, else body;
  `slideType()`; slide panel "Type"). A slide's **design** = its look (style, surface, accent, scene, transition, cards,
  layout when the block matches) + per template element its design fields (`box`, `hidden`, `show`, `anim`, text
  `style`, image frame / fx / mockup look / flip, shape fill…, `_card` / `_box` on items, clientele's logo pills),
  never words, pictures, links, locked or free (`_free`) elements. `applyDesign(from, to)` copies it by path
  (deco via `withDecor`); `designKey(slide)` changes only when the design does. **Similar** = same type, and for body
  slides the same block (`isSimilar`, `similarSlides`). **Apply to similar slides**: `editor/useSimilarOffer` +
  `SimilarBar` (a card at the bottom center of the canvas): after a design change on the open slide, "Same design for the N other
  section breaks?" → Change all N (Undo for 10 s), optional "Also update the template" (the deck's `templateId`, if the person may
  edit it); filmstrip menu "Same design for the other …" does it any time. On a body slide the card asks "Change the other
  body slides too?": Change all N = `applyChange(before, after, to)` on every body slide of any block (only what changed: slide look,
  title / subtitle / footer text style, footer place; never positions or layout), "Only the N like this" = the whole design as above. New slides from the Add-slide picker (grouped
  by type) take the design of a similar slide in the deck (`fitToDeck`). **Templates** = decks with `Deck.template`
  {official?, description?} (migration 0012: `decks.template`, `decks.template_id`); their title is the name, their
  slides the designs. They open / save / version / delete through `/decks/:id` (the editor shows "Template", no review,
  regenerate or share); `GET /decks` leaves them out; `TemplatesController` (`/templates`): list (`TemplateSummary` with
  one preview slide per type), get, create (copy of a template or a deck = "Save as template"), `:id/official` (admin).
  The API owns `official` (a save keeps it; a plain deck can't make itself a template); only admins change official
  templates, PMs their own drafts (`canEditTemplate`; the editor opens others read-only). The house template
  `codesign-template` is seeded from the sample deck. `applyTemplate(deck, tpl)`: the template's base / layers /
  fonts / transition / line art look + each slide's design from its counterpart (same id, else same block k-th, else
  same type; other body slides get the most common body look); the deck keeps client, brand colors, words, pictures.
  Used by the builder (`BuilderInput.templateId`, wizard step 4 picker; always sent, default the house template) and
  Look tab → Template (`TemplateRow.tsx`: Switch template… saves "Before switching to …" first; Save as template).
  Page `/templates` (side nav), components in `components/templates/`, CSS "TEMPLATES" (`50-templates.css`)
  and `66-template-gallery.css`: one template large, its neighbors turned beside it; the app's light flows in the colors of the slide in front (`setRoom`, `roomColors`); a row under it (its pages, edit / duplicate / remove icons); only
  "Start a deck" under the name.
  **AI-built templates** (shared `templateDesign.ts`): Claude answers a description with a `TemplateDesign` (fonts from
  the library, dark / light page colors, base, headings weight + capitals, cards, line weight, transition, a look per
  type with a 1–4 look rhythm for body slides; structured output `TEMPLATE_DESIGN_SCHEMA`, rules
  `TEMPLATE_DESIGN_RULES`), checked by `cleanTemplateDesign`; `applyTemplateDesign` puts it on a deck (pages as custom
  surfaces, takes any skin off; words, pictures, free elements and brand colors stay). New template → "Describe it" =
  `POST /templates/ai` (`TemplateAiController` in the builder module: a copy of the picked template + the design);
  Look → Template → "Restyle with AI…" = `POST /ai/template-design` with `describeLook(deck)`, applied in the browser
  after a "Before restyling with AI" version. Starter seeds carry `template.seed` (API-owned): a higher
  `SEED_TEMPLATES[].version` rewrites the stored copy (kept as a version first).
  **Starter templates** (`apps/api/src/decks/template-seeds.ts`, ids `STARTER_TEMPLATE_IDS` in shared; seeded when
  missing, can't be unmarked; removing one (admins) only sets `template.removed`: off every list, kept as the fallback, brought
  back from "Removed" on `/templates`; what a screen preselects = `startTemplate()`): COdesign (house: the sample deck, used when no template is picked), and the two
  HTML proposals **page for page**: Graphite (Doreen Group, 31 pages) and Line (Make Your Room, 14 pages).
  **Fixed pages** (`Slide.fixed`, `FixedPage.tsx`, CSS `55-fixed-pages.css`): always 16:9, scaled as a whole on any screen,
  no skin or footer; every text, card, rule and table is a free element at its exact place (`TextStyle.size` in cqw,
  `stretch`, `TableElement.design`), the interactive parts are widgets, `Slide.bg` = the page's picture. Generated by
  `node apps/api/scripts/import-proposals.mjs <Doreen.html> <Make Your Room.html>` → `template-pages.ts` +
  `apps/web/public/templates/`: never edit those by hand; change the importer, run it, raise the seed `version`.
  `Slide.fill` (`template-fill.ts`, "In new decks" in a template's slide panel) = what the builder does with a page:
  write (+ guide) | keep (COdesign's own) | references. Words = shared `pages.ts` (`pageWords` numbered list ↔
  `withPageWords`, `renameClient`, `blankPrices`, `sameWords`). **New words must fit**: `fitPage` (`page-fit.ts`) estimates
  lines from real letter widths (`font-widths.ts`; no browser on the server) and widens or shrinks texts that would run
  into what is below; call it after any change of words on a fixed page.
  Add slide offers all their pages ("This deck's template · …" first), client renamed, prices blanked.
  **House template** = `sample.ts` in the skin `studio` (`68-skin-studio.css`): black and white pages in turn, large thin Poppins headings at the top,
  content on the bottom edge, hairlines instead of boxes; title, section and closing pages = a scene in the client's color coming out of black
  (the skin's `.glow`). Changed? Raise its version in `SEED_TEMPLATES`. Decks made before keep their look (no skin on them).
  **Skins**: `deck.theme.skin` (`SKINS` in `skins.ts`) adds `skin-<id>` to slides that aren't fixed (`51-skin-graphite.css`,
  `52-skin-line.css`), so house slides added to such a deck match. Two classes at most: a PM's style wins.
  Thumbnails (`Thumb.tsx`) are drawn when near the screen; pass `eager` where all must be there (print, presenter view).
- **Import a deck** (Decks page → Import: `components/app/ImportDeck.tsx` keeps the job, `ImportDialog.tsx`, CSS `60-import.css`, drawn on `<body>`; `POST /api/imports`,
  raw bytes + `X-File-Name`, ≤ 28 MB; `apps/api/src/import`): .html, .pdf, or a .zip of HTML pages | PDFs | pictures becomes a deck of **fixed
  pages** (`Slide.fixed`, free elements). Every file is untrusted: it is opened only in Chromium through `ScreenshotService.workshop()`
  (its own made-up origin `OWN`, public hosts only, no WebSockets). `import.service.ts` = what is in the file, steps, notes for the PM; `raw.ts` = the shape both
  readers give (`RawPage`, px of a 1440 × 810 `VIEW`). HTML: `html-page.ts` runs in the page (finds the slides: toggled, scrolled, by keys, or a long
  page cut up; lifts out texts, shapes, tables; the rest becomes pictures), `html-reader.ts` drives it. PDF: `pdf-page.ts` runs PDF.js in Chromium and
  reads the page's drawing commands, `pdf-reader.ts` drives it; upright pages are cut into slides. Both put the page together again
  and compare it with the original: too different → `flat` (one picture behind the texts). Functions given to `page.evaluate` must be self-contained
  (tsc turns `import()` into a helper that isn't there). Then `fit-page.ts` / `to-deck.ts`: our closest font (`fonts.ts` `ourFont`), sized so lines break as they did;
  `facts.ts`: Claude names title, client, industry and slide types (without Claude: from the headings). Slides a deck's own keys pass over come in switched
  off. Our own "Download for client" file comes back whole (`takeBack`). Words that are part of a picture stay a picture: a note says so.
- **Working parts of an imported HTML deck** (sliders, canvases, tabs, calculators; `WidgetElement.live` = `LivePart`): the imported file
  itself runs in the element's sandboxed frame and shows only that part of that slide. The file is stored once per import (`SitesService.store`,
  served by `/sites/:id/*`, same sandbox rules) with `partRuntime` as its first script (`import/live-page.ts`: reads `LiveShow` from the
  frame's name, brings the slide up, hides the rest with visibility, passes the presenter's keys on). Import: `html-reader.ts` asks
  `useful()`, then `Bench` (`live-reader.ts`) loads the file in the same kind of frame, `probeParts` uses every control once and groups it with
  what changes (buttons that leave the slide or do nothing stay texts), and `check` compares each part with the original: a part that
  doesn't look right stays a picture, with a note. Texts beside a part stay editable; the words inside belong to the file. `Widget.tsx`
  shows `poster` in the editor, thumbnails, PDF and offline; the file runs only when presenting or tried (double-click). The functions
  that run in the page must be self-contained. Decks driven by keys that redraw one screen keep pictures.
- **Replace the deck** (editor "⋯" and Ctrl+K, not on templates): a new design (same files as Import) takes the open deck's place.
  `POST /imports?save=no` only reads the file and returns the deck on the job (`BuildJob.deck`); `editor/useReplaceDeck.ts` (lives in
  DeckEditor, so the dialog can be closed or the deck presented meanwhile; `ReplaceNote` = the way back) shows it, then keeps a version
  "Before replacing it with <file>", swaps with shared `replaceDeck(current, incoming)` through `persist`, and offers Undo. The swap is the editor's on
  purpose: a job that saved the deck itself could be overwritten by the open editor's autosave. The deck keeps id (share links), title,
  client, research, brief; slides, theme are the file's; review goes back to draft. Every import has its own slide ids (`p-<tag>-<n>`), so
  comments, stats and merges never land on another design's slides. `ImportDialog` + `lib/useImport.ts` are shared with the Decks page.
- **Connected agents (MCP)** (API module `mcp`, shared `agents.ts`, table `agent_connections` = migration 0015; pages `/agents` "Connect Claude" and
  `/connect`, CSS `73-agents.css`): people connect Claude (claude.ai, desktop, Claude Code) or any MCP agent to `<web>/api/mcp`; it acts as them, with their
  role read anew on every request (viewers get only the reading tools). `mcp.controller.ts` = Streamable HTTP without sessions: a server per request
  (`tools.ts` `serverFor`), so a deploy interrupts nobody. A new tool = one `tool(name, read|add|change, …)` there, its work in `agent.service.ts` through the app's
  own services; there is no delete tool, on purpose. `AgentService.change` = one change at a time per deck, a version "Before <agent>'s changes" first (once in 30
  min), then `announce` (the `saved` broadcast, so an open editor merges it instead of saving over it): never call `decks.save` from a tool directly. `guide.ts` =
  what agents are told (instructions, how to design a deck in HTML). Decks made elsewhere come in through `ImportService.start` (HTML in the call, or a one-time
  upload address), new or in place of a deck (`replaceDeck`).
  **Sign-in**: OAuth 2.1 + PKCE by hand in `connections.service.ts` (`oauth.controller.ts`): registered clients aren't stored, their id is what they registered, signed
  with a key from `SUPABASE_SERVICE_ROLE_KEY`; codes live 2 min in memory; tokens (1 h, renewed for 60 days) and personal keys are kept as hashes only. A renewal
  token used long after it was replaced ends the connection. These tokens open nothing but `/api/mcp` (the app's guard doesn't know them). Discovery documents are at the domain's
  root, which only Next answers: `app/.well-known/[...path]`. `ActorRef.agent` marks what an agent did ("via Claude" in Activity, `createdVia: 'mcp'` on decks).
- **Schema changes**: update `packages/shared`, add a migration step in `normalizeDeck`, keep old decks loading.
- **Forms** (`72-forms.css`, the last word on them): one design for every form. A field = a soft well holding its own label
  (`<label>Name<input className="field"/></label>` in `.lib-fields`, `.new-ref-fields`, `.kit-field`, `.mockup-field`, `label.regen-row`…), what is picked = a
  stronger fill, never an outline; 22px titles, no lines under headers or over footers, 42px buttons; `.lib-detail` panels float. A new form: use those classes.
- **Dialogs & errors**: every modal / sheet (`.modal` + `.modal-head` / `.modal-body` / `.scene-code-foot`, `.app-dialog`, shortcuts,
  find, version history `.drawer`, library `.picker`, palette) takes its look from globals.css "DIALOGS · CLEAN PRO" (the last
  section): one flat `--ui-panel` surface, hairline border, radius 12, 15px title + muted line, small ghost close, 32px
  buttons. A new dialog: use those classes. Dialogs, dropdown lists (`::picker(select)`), menus and edit-bar pop-ups
  (`.box-controls`) are frosted glass ("GLASS POP-UPS", `--pop-glass` / `--pop-blur`): the blur is on a `::before` layer
  so fixed pop-ups inside still position against the window; backdrops dim by color and boxes enter by transform only
  (opacity < 1 or a filter on an ancestor turns the blur off). `lib/dialog.tsx` = `notify()` / `await confirmDialog()` (modal, `DialogHost` in
  `app/layout.tsx`); never `window.confirm` / `alert` or inline AI errors.
  **Every delete has a 10-second Undo** (`lib/undo.tsx`: `UndoHost` in `app/layout.tsx`, CSS `58-undo.css`), instead of an "are you
  sure?" (only decks, templates and share links ask as well). Stored things: `deleteLater({kind, id, path, text})`
  (`lib/deleteLater.ts`) hides the item everywhere (`useKept(kind, list)`), sends the DELETE when the time is up or the page
  is left, and brings it back if that fails; never call `api.remove` directly. A screen's own state (the open deck, an unsaved form):
  `useUndo().offer(text, undo)`. On a slide: `offerUndo` in SlideView with `editor/takeBack.ts` (`removedItems`, `removedBy`): it
  puts back just what was deleted, keeps later edits, and goes away when Ctrl+Z already did it; `update()` spots list items
  removed by a block's × by itself. Slides, sections, page pictures, client logo: `useSlideOps`. Cut (Ctrl+X) and Hide don't offer it. Claude API failures (out of credits, bad key,
  overloaded…) become readable messages via `claudeError` / the global `ClaudeErrorFilter` (`api/src/ai/claude-errors.ts`).
- **Claude calls**: all go through `AiService.answer` (or `json` with a schema; `research` has its own loop): streamed, 32k `max_tokens`.
  Never set a small `max_tokens`: Claude's thinking counts towards it, so a hard edit ended with no answer. A cut-off
  or unusable answer is asked for once more.
- **Screenshots** (`references/screenshot.service.ts`): the API container has 640 MB, heavy sites need more. One page at a time,
  lean Chromium flags, no videos, the page in slices joined by sharp, browser killed after 30 s idle. After a crash or a blank
  picture: screen by screen (what was taken before a crash counts), then that without 3D. `memory-guard.ts` kills the browser
  just before the limit, otherwise Linux may kill the API itself. Test changes under a 640 MB limit, heavy sites included.
- **Short interruptions** (a deploy restarts the API): `lib/api.ts` repeats GETs (`Unreachable` when it stays down), `AuthGate`
  keeps the open screen and reconnects by itself, autosave retries. The API answers 503, never 401, when Supabase can't
  be reached: a 401 signs the person out.
- **Type-or-pick fields** (industry, site type, section; a work's "What we did"): `OptionInput kind=…` + `useOptions()` (`lib/options.ts`), one
  list for every form: starter values (shared `options.ts`) + values in use (references, works, logos) + values typed before
  (table `field_options`, migration 0014, API `options` module). The API calls `options.remember(…)` after a save; the form calls
  `refreshOptions()`. The list is our own (on `<body>`, CSS
  `59-options.css`): a typed value nothing uses has an × (`canRemoveOption`, `DELETE /options/:id`, 10-second Undo); one in use says so. A new such field: a kind in `OPTION_KINDS`, `OptionInput`, `remember`. Service stays the fixed pair Tech / Creative.
- **Error messages** are for PMs: what happened + what to do, no library text, no names of keys or tables. Database errors go through
  `storeError(what, detail)` (`api/src/common/store-error.ts`: detail to the log), Claude's through `plainError`, screenshots' through
  `plainShotError`; the web app's fallback is `errorText` in `lib/api.ts`.
- **Autosave**: slide edits commit after 500ms, DeckEditor queues one PUT at a time (600ms debounce); flush before
  download, delete, restore, tab hide. Save state shows in the top bar.
- **Version history**: table `deck_versions` (migration 0005; file store under `data/decks/versions` otherwise).
  A save snapshots the previous state when the newest version is > 10 min old (40 auto kept); named versions are
  kept; new decks get "Original"; restore first saves "Before restoring …" and keeps the current research/brief.

## Conventions

- TypeScript strict everywhere; shared types come from `@pm-deck/shared`, never redefined.
- NestJS: one module per domain; guards for roles; validate request bodies.
- No new UI libraries without reason; styling lives in `app/styles/*.css` (imported by `globals.css`).
- Immersive scenes: cap pixel ratio, pause on hidden tab, reduced-motion still frame, CSS fallback.
- Don't paste or commit secrets. `.env*` and `apps/api/data/decks/*.json` are gitignored.
- Push `main` to GitHub and GitLab together: `git push origin main` (origin has two push URLs:
  `git@github.com:shykat-tech/COpresentation.git` and `git@gitlab.com:codesigntheory/codeck/deck-builder.git`; remote
  `gitlab` = GitLab alone). GitLab branch-per-feature later.

## Status

- ✅ M1 deck renderer prototype; ✅ M1.1 per-slide themes, scenes + sliders, text styling, logo/award
  images, brand hero (co.design hero style), descender fix.
- ✅ M2: Supabase decks/storage, reference library (screenshot → section pick → crop),
  "Add from library" on references slides, activity feed. RLS is on with no policies; only the API (secret key)
  has access.
- ✅ M3 deck builder: `/decks/new` wizard (client → research quick/focused/deep → brief → generate).
  Generation starts from the sample deck as COdesign's template: COdesign slides are kept, `SLIDE_SPECS` in
  `builder.service.ts` lists the client-specific slides Claude rewrites. `builder/fill.ts` turns a template slide
  into a JSON schema (text only) and merges the answer back, so Claude never touches layout/images/settings.
  Budget costs are never generated (always "—", PM fills them). Failed slides are hidden, never left with another
  client's text. References come from the library (industry + service, by rating). Jobs live in memory and are
  polled (`GET /builder/jobs/:id`). Research + brief are saved on the deck and fed to "Ask AI". Duplicate/delete decks.
  Research step: "What should Claude look into?" (`context`, kept on `ClientResearch.context`). Brief step: **files from
  the client** (`BriefFiles.tsx`; filled-in forms, RFPs, sheets: PDF / images as themselves, docx / xlsx / pptx / odt
  unzipped to text in `builder/brief-files.ts`) → `POST /builder/files` (raw bytes, `X-File-Name`) → Claude reads each
  once into `BriefFile` {summary, text} (the PM can correct the text); `BuilderInput.files` feed `buildContext` and the
  saved brief. Generate step: a template, or `design: 'ai'` = "No template: Claude designs it" (house template's slides,
  then `ai.templateDesign` from the client + pitch plan + `designHint`, applied with `applyTemplateDesign`).
  **Generate again**: top bar "⋯" (editors; also in Ctrl+K) = `editor/RegenerateDialog.tsx`:
  `RegeneratePrefs` (shared `builder.ts`): rewrite on/off + tone (`REGEN_TONES`) + free instructions; look = brand
  color, pages dark/light, style layer, background scene, highlights, font pair (`applyRegenLook`). Look only = applied
  in the browser after a "Before restyling" version. Rewrite = `POST /builder/regenerate` job (`startRegenerate`):
  saves "Before generating again", rewrites the shown `GENERATED_SLIDE_IDS` slides from their current text (a budget
  with prices is skipped; a failed slide keeps its text), applies the look onto the deck as it is now, saves in place.
  With `templateId` (Look → Template → Switch → "Write it in …") the deck is written anew in that template's pages.
  **Page templates** (`builder/pages.ts`): the template's pages for this client (`pageDeck`), one Claude call per "write"
  page (words only). Demos (`planDemos`): adapt (same demo, new words) | rebuild (a new widget for this client, ≤ 8, placed
  in the free room next to the text by `roomFor`) | skip (page hidden). `joinPages`: investment options 1 and 2 use the same
  words, the closing button opens a demo. Prices are never written.
- ✅ Works library: `/works` stores past projects (cover image + color + gallery pages, table `works`).
  Deck → Case studies switches a work on/off: `workSlides()` in `packages/shared/src/works.ts` copies it into
  slides (`caseStudy` cover + one `caseGallery` per gallery, tagged `workId`); editing those slides never changes
  the library. Cover layouts split/bleed/full/centered, gallery layouts in `GALLERY_SLOTS`.
- ✅ Auth & roles: Google sign-in through Supabase Auth, @co.design only, Admin / PM / Viewer (see Core concepts).
- ✅ User ids next to the names (migration 0007): `created_by_id` (decks, deck_versions), `added_by_id`
  (reference_items, works), `actor_id` (activity), from `@Actor()` (`ActorRef {id, name}`). A deck's creator id is
  server-owned: saves keep the stored one, whatever the client sends; restores keep it too.
- ✅ Canva parity: notes + presenter view, PDF, find & replace, shortcuts, zoom, layers, grouping, sections + grid,
  text effects, QR, tables, charts, video / embeds, Unsplash photos, background removal, brand kits, comments +
  approvals, share links + viewer analytics, live presence + merge. Not done: curved text, AI image generation.
- ✅ Slide types, templates library (`/templates`, new deck / switch / save as template), apply design to similar slides.
- ✅ Interactive HTML element; the starter templates' live slides; logo library; AI-built templates + Restyle with AI;
  built-in widgets (pricing calculator, stepper, compare toggle, option switcher); AI-made HTML widgets.
- ✅ Import a deck from HTML, PDF or a zip (Decks page → Import); replace the open deck with a new design (editor "⋯").
- ⏭ Next: logos beyond pictures (the cover's client lockup from the library), more built-in widgets.
- ✅ MCP server: Claude and other agents connect as a person (`/agents`), make and change decks, use the libraries.
- Later: case-study library, more line art / scene presets, model switching
  in settings (admin-only, currently locked).
