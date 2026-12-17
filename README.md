# COpresentation

COdesign's in-house pitch deck system. PMs build client pitch decks from brand templates, a curated reference library
and AI research. Decks are responsive HTML, presented from a link or sent to the client as one offline file. It
replaces Canva for client pitches. The main focus is **tech pitches** (websites, apps, e-commerce), with **design
services** as optional add-ons.

![The deck editor](docs/screenshots/editor-dark.webp)

> The repo and its packages still use the old name `pm-deck`.

## Contents

- [Features](#features)
  - [Decks dashboard](#decks-dashboard)
  - [Deck builder (AI)](#deck-builder-ai)
  - [The editor](#the-editor)
  - [Editing on the canvas](#editing-on-the-canvas)
  - [Elements you can add](#elements-you-can-add)
  - [Ask AI](#ask-ai)
  - [Looks, themes and live scenes](#looks-themes-and-live-scenes)
  - [Device mockups](#device-mockups)
  - [References and case studies](#references-and-case-studies)
  - [Presenting and sharing](#presenting-and-sharing)
  - [Team work](#team-work)
  - [Sign-in and roles](#sign-in-and-roles)
- [Run it locally](#run-it-locally)
- [Repo layout](#repo-layout)
- [Roadmap](#roadmap)

## Features

### Decks dashboard

![Decks dashboard](docs/screenshots/dashboard-dark.webp)

- Every deck as a card showing its real cover slide.
- **All / Mine**, search by title, client or industry, and sort. The choice is remembered in the browser.
- Duplicate and delete decks.
- An activity feed: who made, edited or generated what.
- Light and dark mode for the whole app (the sun / moon button). The first visit follows the system setting.

### Deck builder (AI)

`/decks/new` is a wizard: **client → research → brief → generate**.

- **Research** in three depths (quick, focused, deep). Claude searches the web about the client.
- **Brief**: who the deck is for and what it pitches. Research and brief are saved on the deck and feed Ask AI later.
- **Generate**: starts from COdesign's template deck. COdesign's own slides are kept, and Claude rewrites only the
  client-specific ones, text only, so layouts, images and settings stay intact.
- References are picked from the library by industry and service, best rated first.
- Budget costs are never generated. They stay "—" for the PM to fill in.

### The editor

![Editor in light mode](docs/screenshots/editor-light.webp)

- A 3-column layout:
  - **Left panel: the deck.** Client and brand, look and type, audience and content.
  - **Middle: the canvas** with the filmstrip and speaker notes.
  - **Right panel: the slide.** Name, layout, cards, appearance and background scene.
- **Audience settings** do the first draft for you:
  - New / Existing / Retainer client sets the intro, the clientele and the awards slides.
  - Tech / Design services show or hide the slides for each service.
- **Filmstrip**:
  - Drag to reorder.
  - Hover between two slides to add one there.
  - Per-slide menu: copy / paste slide (across decks too), hide, duplicate, delete.
  - Named sections.
- **Grid view** shows every slide at a glance.

  ![Slide grid](docs/screenshots/grid.webp)

- **Add a slide**: blank, or any template (cover, about, clientele, services, awards, case study, brief, features,
  references, sitemap, workflow, tech stack, budget, terms, contact…).

  ![Add a slide](docs/screenshots/add-slide.webp)

- **Layouts** per slide: each template has variants (split, centered, columns, cards, rows…). **Reset positions**
  puts moved pieces back.
- **Autosave**, **undo / redo** per slide, and **version history** (automatic snapshots plus named versions, restore
  any of them).
- **Find & replace**, **canvas zoom** (Ctrl + wheel, Ctrl ±, Ctrl 0), **rulers and guides** (Shift+R), and a
  **shortcuts sheet** (`?`).

### Editing on the canvas

Canva-style: click to select and drag, double-click to type.

- **Every piece is editable**, including the template's logos, rules, labels, item numbers and footer.
- **Free placement**: move, resize and rotate anything. It snaps to other elements, the slide margins, a grid and
  your guides. A drop onto another element slides to the nearest free spot (hold Alt to overlap on purpose).
- **Drag-select**: drag from an empty spot to select everything the box touches. Cards are picked whole, not the
  texts inside them.

  ![Drag-select whole cards](docs/screenshots/drag-select.webp)

- **Shift-click** selects several elements, to align, distribute, move or style them together.
- **Group** with Ctrl+G and ungroup with Ctrl+Shift+G. **Layers** shows the order, and lets you hide or lock
  pieces.
- **Text styling**: font (18 bundled fonts), size, weight, color, gradient, italic, case, alignment, letter spacing,
  line height, shadow, outline, hollow and highlight.
- **Part of a text**: bold, italic, underline, strikethrough, color or highlight just the selected words.
- **Line breaks**: Shift+Enter.

  ![Text tools](docs/screenshots/text-tools.webp)

- **Per element**:
  - Opacity (keys 1–9 and 0).
  - Animation, with the slide or on click.
  - Link (a URL or another slide).
  - Show on desktop or phone only.
  - Lock.
  - Hide (it isn't sent to the client).
- **Cards**: duplicate (Ctrl+D), remove, reorder. Style them per slide or per card: background, border, corners,
  inner space, shadow, accent edge.
- **Pictures**:
  - Crop (focus point + zoom), flip, effects.
  - Remove the background, in the browser, with a live progress overlay.
  - Clip a picture to a shape.
- **Copy / paste**: elements between slides and decks, copy / paste style (Ctrl+Alt+C / V), one text role's style
  on the whole slide or deck.
- The edit bar always stays on one line. When space is short, the last tools fold behind **More tools**.

### Elements you can add

![Insert menu](docs/screenshots/insert.webp)

- Headings and text boxes. Double-click an empty spot to type there.
- Images, plus **Unsplash** photo search (credit added automatically).
- Icons and 20 shapes: rectangles and circles up to stars, arrows and speech bubbles. Shapes can hold text.
- **Tables**: type in the cells, Tab adds rows.
- **Charts**: column, bar, line, area, pie, donut. Paste data straight from a spreadsheet.

  ![Chart on a slide](docs/screenshots/chart.webp)

- **Video and embeds**: YouTube, Vimeo, Loom, Figma, video files, any page. A poster in the editor, live when
  presenting.
- **QR codes**.

### Ask AI

![Ask AI about a slide](docs/screenshots/ask-ai.webp)

A button at the bottom of the canvas opens into an input.

- **With an element selected**, Claude rewrites that element.
- **With nothing selected**, Claude edits the whole slide: its visible, unlocked texts and pictures, as one undo
  step.
- Edits keep position, animation, links and locks. If Claude can't do something (such as moving things or changing
  the background), it says so in the edit bar.
- Claude knows the deck's research and brief.
- Errors from the Claude API (out of credits, bad key, overloaded) show as readable messages in a dialog.

### Looks, themes and live scenes

![Background scenes](docs/screenshots/scene.webp)

- **Style layers**: Regular, Premium (glow, depth, grain) and Immersive (live WebGL scenes), combinable. "Auto" gives
  covers and dividers the strongest layer and keeps budget and terms calm.
- **Per slide page theme**: follow the deck, dark, light, brand or any custom color. Text contrast is automatic.
  The accent is neutral or the client's brand.
- **Live scenes**: Aurora, Silk, Mesh, Drift and Halo.
  - Sliders for grain, noise, intensity, speed and pointer response.
  - Click the background to drag and zoom the scene.
  - Pixel ratio is capped and the scene pauses in hidden tabs. Reduced motion gets a still frame, and browsers
    without WebGL get a CSS fallback.
- **Your own scene**: paste or upload HTML (a shader, canvas, anything), or describe it and Claude writes it. It
  runs in a sandboxed frame.
- **Transitions**: cut, fade, push, zoom. The background can run continuously across slides.
- **Brand kits**: colors, fonts and logo in one click.

### Device mockups

![Picture on a laptop mockup](docs/screenshots/mockup.webp)

- Pictures sit in browser, laptop and phone frames, or on **photo mockups** (real device photos, picture warped onto
  the screen in perspective).
- **Looks**: fade the edges, frame shape, zoom and focus, photo brightness.
- **Several screens per photo** (a laptop and a phone side by side). Each screen shows its own picture: set it in
  the edit bar, or drop a file onto that screen.
- **Mockup library** (`/mockups`):
  - Upload any device photo. A see-through screen is found right away; on an ordinary photo, **AI finds the
    screen** and erases it on save.
  - Drag the corners to fine-tune.
  - Set the device and screen shape.

  ![Mockup editor](docs/screenshots/mockup-editor.webp)

### References and case studies

![References slide](docs/screenshots/references.webp)

- **Reference library**:
  - Add a link and a full-page screenshot is captured.
  - Pick and crop the section.
  - Tag by site type, section and service, and rate.
  - Upload your own picture if you like.
- **References slides**: grid, spotlight, list, one-at-a-time and moodboard layouts. Primary references go on the
  slide; secondary and tertiary ones go in a "More references" drawer.
  - **See it on the page**: opens the full page with the section highlighted.
  - **Open live**: jumps to that section on the real site.
- **Works library** (`/works`): past projects with a cover and gallery pages. Switch a work on in the deck and it
  becomes a case study cover plus gallery slides. Editing those slides never changes the library.

### Presenting and sharing

![Presenting](docs/screenshots/present.webp)

- **Present**: full screen, arrow keys, swipe, click-through animations, transitions.
- **Presenter view**: a second window with a timer, the current and next slide, and the speaker notes.
- **Share links** (`/p/<token>`): no sign-in needed. There's one link per audience, with view stats (who watched
  which slide, for how long).
- **Download for client**: one offline HTML file with fonts, images and the player inlined. Notes, research, hidden
  elements and internal data are stripped out.
- **PDF**: every slide as a page, through the browser's print.

### Team work

- **Comments**: pins on the slide, threads, replies, resolve, @mentions.
- **Review status**: draft → review → approved / changes requested.
- **Live presence**: see who else is in the deck and on which slide. A teammate's saves merge in per slide.

### Sign-in and roles

- Google sign-in through Supabase, limited to `@co.design` addresses.
- **Admin / PM / Viewer**:
  - Viewers get read-only screens.
  - Admins manage people and settings.
  - Admins can lock template pieces as brand locks; PMs can't unlock those.
- Without Supabase configured, sign-in is off and everyone is a local admin (for development).

## Run it locally

Requires Node 20+.

```bash
npm install                                   # also builds packages/shared
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local

npm run dev:api                               # http://localhost:4000/api
npm run dev:web                               # http://localhost:3000
```

If you change `packages/shared`, run `npm run build:shared` again.

**Environment** (`apps/api/.env`):

| Variable | What it's for |
| --- | --- |
| `ANTHROPIC_API_KEY`, `CLAUDE_MODEL` | Ask AI, deck builder, research, AI scenes, AI screen finder |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Decks, libraries, uploads, team features. Without them, decks are JSON files in `apps/api/data/decks/` |
| `SUPABASE_DB_URL` | `npm run db:migrate` |
| `ALLOWED_EMAIL_DOMAINS`, `ADMIN_EMAILS`, `DEFAULT_ROLE` | Who may sign in, and with which role |
| `UNSPLASH_ACCESS_KEY` | Photo search (Insert → Photo) |

`apps/web/.env.local` needs `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

**Other commands**:

```bash
npm run db:migrate                            # apply supabase/migrations in order
npm run browsers -w @pm-deck/api              # one-time: Chromium for reference screenshots
npm run build                                 # production build of everything
```

To reset the sample deck, delete `apps/api/data/decks/doreen-corporate.json` or call
`POST /api/decks/doreen-corporate/reset`.

## Repo layout

npm workspaces:

| Path | What's in it |
| --- | --- |
| `apps/web` | Next.js 15 (App Router, React 19). Dashboard, editor, deck renderer, libraries, settings, client player |
| `apps/api` | NestJS 11. Decks, assets, references (Playwright screenshots), works, mockups, team, Claude (`ai`, `builder`) |
| `packages/shared` | The deck schema, helpers, the sample deck. Used by both apps |
| `supabase/migrations` | SQL migrations, applied in order |
| `docs/` | Milestone notes and these screenshots |

[`CLAUDE.md`](CLAUDE.md) is the detailed project guide: concepts, conventions, where each feature lives.

## Roadmap

- ✅ Deck renderer, per-slide themes, live scenes, text styling
- ✅ Supabase, reference library, activity feed
- ✅ AI deck builder (research → brief → generate)
- ✅ Works library and case studies
- ✅ Google sign-in, roles
- ✅ Canva-level editing: free placement, shapes, tables, charts, embeds, mockups, comments, share links, live presence
- ⏭ **MCP server**: PMs generate decks from their own Claude, and the decks appear on the dashboard
- Later: more line art and scene presets, model choice in settings, curved text, AI image generation
