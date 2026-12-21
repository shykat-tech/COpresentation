import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sharedSrc = path.resolve(here, '../../packages/shared/src/index.ts');

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Lets a second dev server run side by side (e.g. for tests) without sharing .next.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // The dev badge sits bottom right, clear of the side nav's profile card.
  devIndicators: { position: 'bottom-right' },
  transpilePackages: ['@pm-deck/shared'],
  // esbuild bundles the stand-alone deck player (app/player/bundle) at runtime.
  serverExternalPackages: ['esbuild'],
  // Use the shared package's TypeScript source directly, so the web app never
  // runs against a stale packages/shared/dist build.
  webpack: (config) => {
    config.resolve.alias = { ...config.resolve.alias, '@pm-deck/shared$': sharedSrc };
    return config;
  },
};
export default nextConfig;
