import path from 'node:path';
import { build, type Plugin } from 'esbuild';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const webRoot = process.cwd();
const shared = path.resolve(webRoot, '../../packages/shared/src/index.ts');
let cached: { js: string; css: string } | null = null;

/**
 * The shared package also exports the sample deck (another client's content). The player never uses it,
 * and it must never end up in a file sent to a client, so it is replaced with an empty stub.
 */
const noSampleDeck: Plugin = {
  name: 'no-sample-deck',
  setup(b) {
    b.onResolve({ filter: /^\.\/sample$/ }, (args) =>
      args.importer.includes(`${path.sep}packages${path.sep}shared${path.sep}`)
        ? { path: 'sample-stub', namespace: 'stub' }
        : undefined,
    );
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      contents: 'export const sampleDeck = undefined;',
      loader: 'js',
    }));
  },
};

/**
 * Sign-in has no place in a file sent to a client: the session module (and the Supabase client
 * with it) is replaced with a signed-out stub.
 */
const noSession: Plugin = {
  name: 'no-session',
  setup(b) {
    b.onResolve({ filter: /^(\.\/session|@\/lib\/session)$/ }, () => ({ path: 'session-stub', namespace: 'session' }));
    b.onLoad({ filter: /.*/, namespace: 'session' }, () => ({
      contents:
        "export const getSupabase = () => null; export const accessToken = async () => null; export const SESSION_ENDED = 'pmdeck:session-ended';",
      loader: 'js',
    }));
  },
};

/**
 * Editor-only tools the player never runs: background removal (an ONNX model runtime, ~1 MB of JS that esbuild
 * would inline from its dynamic import) is replaced with a stub.
 */
const noEditorTools: Plugin = {
  name: 'no-editor-tools',
  setup(b) {
    b.onResolve({ filter: /^@\/lib\/bgRemove$/ }, () => ({ path: 'bg-stub', namespace: 'editor-tools' }));
    b.onLoad({ filter: /.*/, namespace: 'editor-tools' }, () => ({
      contents: "export const removeBackgroundOf = async () => { throw new Error('Not available here'); };",
      loader: 'js',
    }));
  },
};

/**
 * The deck player (JS + CSS, fonts inlined) for "Download for client".
 * Built on request with esbuild so it always matches the current renderer; cached outside dev.
 */
export async function GET() {
  if (!cached || process.env.NODE_ENV === 'development') {
    const out = await build({
      entryPoints: [path.join(webRoot, 'player/main.tsx')],
      bundle: true,
      minify: true,
      write: false,
      outdir: 'out',
      format: 'iife',
      target: ['es2020'],
      jsx: 'automatic',
      loader: { '.woff2': 'dataurl', '.woff': 'dataurl', '.webp': 'dataurl' },
      alias: { '@pm-deck/shared': shared, '@': webRoot },
      nodePaths: [path.resolve(webRoot, '../../node_modules'), path.join(webRoot, 'node_modules')],
      define: {
        'process.env.NODE_ENV': '"production"',
        'process.env.NEXT_PUBLIC_API_URL': '""',
      },
      plugins: [noSampleDeck, noSession, noEditorTools],
      logLevel: 'silent',
    });
    const file = (ext: string) => out.outputFiles.find((f) => f.path.endsWith(ext))?.text ?? '';
    cached = { js: file('.js'), css: file('.css') };
  }
  return Response.json(cached, { headers: { 'cache-control': 'no-store' } });
}
