#!/usr/bin/env node
/* global process, console */
/*
 * After `next build` of apps/marketing: fail if any Go Ship product code reached the public site.
 * Lint stops forbidden imports at the source; this checks what was actually built.
 * Usage: node scripts/check-marketing-bundle.mjs [buildDir]   (default apps/marketing/.next)
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Strings that only appear when product code, the AI SDK or the app database is bundled. */
export const FORBIDDEN = [
  '@anthropic-ai/sdk',
  'node:sqlite',
  'DatabaseSync',
  'GO_SHIP_',
  'go-ship.db',
];
const SCANNED = /\.(js|mjs|cjs|json|html|rsc|map)$/;
// Next's build cache and traced dependency lists are not shipped code.
const SKIPPED_DIRS = new Set(['cache']);

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (!SKIPPED_DIRS.has(name)) yield* files(full);
    } else if (SCANNED.test(name) && !name.endsWith('.nft.json')) {
      yield full;
    }
  }
}

/** Returns one "file: string" line per forbidden string found under dir. */
export function findForbidden(dir, forbidden = FORBIDDEN) {
  const hits = [];
  for (const file of files(dir)) {
    const text = readFileSync(file, 'utf8');
    for (const needle of forbidden) {
      if (text.includes(needle)) hits.push(`${relative(dir, file)}: ${needle}`);
    }
  }
  return hits;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = process.argv[2] ?? 'apps/marketing/.next';
  const hits = findForbidden(dir);
  if (hits.length > 0) {
    console.error(`Marketing bundle contains product code:\n${hits.join('\n')}`);
    process.exit(1);
  }
  console.log(`Marketing bundle check passed (${dir}).`);
}
