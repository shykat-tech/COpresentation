# One image for both services (docker-compose picks the command): the web app and the API.
#  - Playwright's image: Node + the Chromium the API uses for reference screenshots (version = package-lock's playwright).
#  - The web app bundles the client player with esbuild at runtime from its own source, so the image keeps the
#    source tree and node_modules (no Next "standalone" output).
FROM mcr.microsoft.com/playwright:v1.66.0-noble

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Dependencies first (cached while package files don't change). postinstall builds packages/shared.
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY packages/shared packages/shared
RUN npm ci --no-audit --no-fund

COPY . .

# The browser's settings are fixed into the web build.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN=co.design
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
    NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN=$NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN

RUN npm run build

ENV NODE_ENV=production
