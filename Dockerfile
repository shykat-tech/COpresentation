# syntax=docker/dockerfile:1
# One image for both services (docker-compose picks the command): the web app and the API.
# Built in stages so the image that runs holds only Node, Chromium's headless shell, the production
# dependencies and the build output, in layers ordered from rarely to often changing (a deploy then
# downloads only what changed: usually the last layer, the build).
#  - The web app bundles the client player with esbuild at runtime from its own source, so apps/web keeps
#    its source next to .next (no Next "standalone" output).
#  - The API uses Chromium (Playwright) for reference screenshots and reading sites in the deck builder.
ARG NODE_IMAGE=node:22-bookworm-slim

# ---- 1. build: every dependency (dev too), then build shared, API and web ----
FROM ${NODE_IMAGE} AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
# postinstall builds packages/shared, so its source comes in with the dependencies
COPY packages/shared packages/shared
RUN npm ci --no-audit --no-fund
COPY . .
# The browser's settings are fixed into the web build.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN=co.design
# The commit being built (CI passes it); shown next to the version on the decks page.
ARG APP_BUILD=dev
ENV APP_BUILD=$APP_BUILD
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
    NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN=$NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN
# .next/cache only speeds up the next build: not needed to run.
RUN npm run build && rm -rf apps/web/.next/cache

# ---- 2. production dependencies only (changes only with package-lock.json) ----
FROM ${NODE_IMAGE} AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
# Scripts off (the root postinstall needs TypeScript, a dev dependency); then the two packages whose own
# install scripts matter run theirs. pdfjs-dist runs inside Chromium only: its canvas for Node (35 MB) stays out.
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
 && npm rebuild esbuild sharp \
 && rm -rf node_modules/@napi-rs/canvas* \
 && npm cache clean --force

# ---- 3. the image that runs ----
FROM ${NODE_IMAGE}
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
COPY --from=prod-deps /app/node_modules ./node_modules
# Chromium's headless shell (all the API launches) + its system libraries, from the installed Playwright,
# so the browser always matches the package's version.
RUN node node_modules/playwright/cli.js install --with-deps --only-shell chromium \
 && rm -rf /var/lib/apt/lists/* /root/.cache /tmp/*
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/packages/shared ./packages/shared
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/web ./apps/web
