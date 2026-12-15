/* global process, console */
/*
 * Production build of the API: one esbuild bundle per deployment profile (ADR-005, api plan §3.4).
 * Workspace packages (@go-ship/*) ship TypeScript source, so they are bundled; every other
 * package stays an external import resolved from node_modules at runtime.
 * The metafile is written next to the bundle so scripts/check-api-bundle.mjs can audit inputs
 * and external imports.
 */
import { build } from 'esbuild';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, 'dist');
const PROFILES = { public: 'src/main.ts' };

/** Bare imports are external unless they are workspace packages. */
const externals = {
  name: 'externals',
  setup(b) {
    b.onResolve({ filter: /.*/ }, (args) => {
      if (args.kind === 'entry-point' || isAbsolute(args.path) || args.path.startsWith('.'))
        return undefined;
      if (args.path.startsWith('@go-ship/')) return undefined;
      return { path: args.path, external: true };
    });
  },
};

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
for (const [profile, entry] of Object.entries(PROFILES)) {
  const result = await build({
    absWorkingDir: root,
    entryPoints: { [profile]: entry },
    outdir: dist,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    sourcemap: true,
    metafile: true,
    legalComments: 'none',
    logLevel: 'warning',
    plugins: [externals],
  });
  writeFileSync(join(dist, `${profile}.meta.json`), JSON.stringify(result.metafile, null, 2));
  console.log(`built dist/${profile}.js`);
}
process.exitCode = 0;
