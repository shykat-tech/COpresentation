import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sharedSrc = path.resolve(here, '../../packages/shared/src/index.ts');
/** The app's version: the root package.json's "version" (bump it for a release). */
const { version } = JSON.parse(fs.readFileSync(path.resolve(here, '../../package.json'), 'utf8'));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Shown on the decks page: version + the build (the commit GitLab built; "dev" on a local machine).
  env: { NEXT_PUBLIC_APP_VERSION: version, NEXT_PUBLIC_APP_BUILD: process.env.APP_BUILD || 'dev' },
  // Lets a second dev server run side by side (e.g. for tests) without sharing .next.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // The dev badge sits bottom right, clear of the side nav's profile card.
  devIndicators: { position: 'bottom-right' },
  transpilePackages: ['@pm-deck/shared'],
  // esbuild bundles the stand-alone deck player (app/player/bundle) at runtime.
  serverExternalPackages: ['esbuild'],
  // Use the shared package's TypeScript source directly, so the web app never
  // runs against a stale packages/shared/dist build.
  // Saying yes to an agent must be a person's own click: never inside another site's page.
  headers: async () => [
    {
      source: '/connect',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
        { key: 'Referrer-Policy', value: 'no-referrer' },
      ],
    },
  ],
  webpack: (config) => {
    config.resolve.alias = { ...config.resolve.alias, '@pm-deck/shared$': sharedSrc };
    return config;
  },
};
export default nextConfig;
