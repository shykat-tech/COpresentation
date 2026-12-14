import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sharedSrc = path.resolve(here, '../../packages/shared/src/index.ts');

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@pm-deck/shared'],
  // Use the shared package's TypeScript source directly, so the web app never
  // runs against a stale packages/shared/dist build.
  webpack: (config) => {
    config.resolve.alias = { ...config.resolve.alias, '@pm-deck/shared$': sharedSrc };
    return config;
  },
};
export default nextConfig;
