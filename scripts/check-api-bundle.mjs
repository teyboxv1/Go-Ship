#!/usr/bin/env node
/* global process, console, URL */
/*
 * After `pnpm --filter @go-ship/api build`: fail if product code reached a deployment bundle
 * (ADR-005, docs/plans/api-architecture.md §4.2, §6.2). Three checks on apps/api/dist:
 *   1. no forbidden string (AI SDK, SQLite, product env names, product DB file) in any output;
 *   2. the esbuild metafile lists no bundled input from a product package;
 *   3. every external import is on the allow-list of runtime packages.
 * Usage: node scripts/check-api-bundle.mjs [distDir]   (default apps/api/dist)
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FORBIDDEN = ['@anthropic-ai', 'node:sqlite', 'DatabaseSync', 'GO_SHIP_', 'go-ship.db'];
/** Bundled inputs from product packages. M5 may bundle only their waitlist subfolders. */
export const FORBIDDEN_INPUT =
  /(^|\/)packages\/(?:ai|content|ingest|services|db|core)\/(?!src\/waitlist\/)/;
/** External imports a deployment bundle may load from node_modules at runtime. */
export const ALLOWED_EXTERNAL = [
  /^node:(?!sqlite$)[a-z_/]+$/,
  /^@nestjs\/(common|core|platform-fastify|swagger)(\/.*)?$/,
  /^fastify$/,
  /^reflect-metadata$/,
  /^rxjs(\/.*)?$/,
  /^zod(\/.*)?$/,
];
const SCANNED = /\.(js|mjs|cjs|json|map)$/;

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* files(full);
    else if (SCANNED.test(name)) yield full;
  }
}

function metafileProblems(dir, metaFile) {
  const problems = [];
  const meta = JSON.parse(readFileSync(join(dir, metaFile), 'utf8'));
  for (const input of Object.keys(meta.inputs ?? {})) {
    if (FORBIDDEN_INPUT.test(input.replaceAll('\\', '/')))
      problems.push(`${metaFile}: bundles ${input}`);
  }
  for (const output of Object.values(meta.outputs ?? {})) {
    for (const imported of output.imports ?? []) {
      if (!imported.external) continue;
      if (!ALLOWED_EXTERNAL.some((pattern) => pattern.test(imported.path))) {
        problems.push(`${metaFile}: imports ${imported.path} at runtime (not on the allow-list)`);
      }
    }
  }
  return problems;
}

/** Every problem found in a built dist folder; empty when the bundle is clean. */
export function findForbidden(dir) {
  const problems = [];
  const metaFiles = readdirSync(dir).filter((name) => name.endsWith('.meta.json'));
  if (metaFiles.length === 0) problems.push('no *.meta.json: build with apps/api/build.mjs first');
  for (const file of files(dir)) {
    const text = readFileSync(file, 'utf8');
    for (const marker of FORBIDDEN) {
      if (text.includes(marker)) problems.push(`${relative(dir, file)}: contains "${marker}"`);
    }
  }
  for (const metaFile of metaFiles) problems.push(...metafileProblems(dir, metaFile));
  return problems;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const dir = process.argv[2] ?? join(root, 'apps/api/dist');
  if (!existsSync(join(dir, 'public.js'))) {
    console.error(
      `check-api-bundle: ${dir}/public.js not found. Run pnpm --filter @go-ship/api build.`,
    );
    process.exit(1);
  }
  const problems = findForbidden(dir);
  if (problems.length > 0) {
    console.error('check-api-bundle: product code found in the API bundle:');
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(`check-api-bundle: ${relative(root, dir) || dir} is clean.`);
}
