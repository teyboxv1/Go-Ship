/* global process, console, URL */
// Deterministic shard plan for the PGlite `*.db.test.ts` files (CI only).
//
// Vitest's own `--shard` orders files by a hash of their path, which put 195 s in one of four
// shards and 69 s in another. This plan uses the measured per-file durations in
// db-test-weights.json and the longest-processing-time rule instead: heaviest file first, each
// into the currently lightest shard; ties broken by path. The input is the file list Vitest itself
// collects (`vitest list --filesOnly --json`), so a new DB test file is always planned (with the
// median weight until db-test-weights.json is refreshed) and never silently left out.
//
// Usage: node scripts/ci/db-shards.mjs <vitest-list.json> <count> <index> <out-planned.json>
//   prints the shard's files (repo-relative, one per line) and writes them to out-planned.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DB_TEST_SUFFIX = '.db.test.ts';

/** Repo-relative POSIX path of a file Vitest reported (absolute on the runner). */
export function toRelative(file, root) {
  const f = file.replace(/\\/g, '/');
  const r = root.replace(/\\/g, '/').replace(/\/$/, '') + '/';
  return f.startsWith(r) ? f.slice(r.length) : f;
}

/** Splits `files` into `count` shards; returns an array of sorted path arrays. */
export function planShards(files, weights, count) {
  if (!Number.isInteger(count) || count < 1) throw new Error(`bad shard count: ${count}`);
  const unique = [...new Set(files)];
  if (unique.length !== files.length) throw new Error('duplicate file in the input list');
  // A path that is a substring of another would make Vitest's filter run both in one shard.
  for (const a of unique)
    for (const b of unique)
      if (a !== b && b.includes(a)) throw new Error(`filter ambiguity: ${a} is inside ${b}`);
  const known = unique.map((f) => weights[f]).filter((w) => typeof w === 'number');
  const sorted = [...known].sort((x, y) => x - y);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 1000;
  // A floor keeps fully skipped files (weight 0) spread out instead of piling into one shard.
  const weightOf = (f) => Math.max(typeof weights[f] === 'number' ? weights[f] : median, 100);
  const order = [...unique].sort((a, b) => weightOf(b) - weightOf(a) || (a < b ? -1 : 1));
  const bins = Array.from({ length: count }, () => ({ total: 0, files: [] }));
  for (const f of order) {
    let best = 0;
    for (let i = 1; i < count; i++) if (bins[i].total < bins[best].total) best = i;
    bins[best].total += weightOf(f);
    bins[best].files.push(f);
  }
  return bins.map((b) => [...b.files].sort());
}

function main(argv) {
  const [listPath, countArg, indexArg, outPath] = argv;
  const count = Number(countArg);
  const index = Number(indexArg);
  if (!listPath || !outPath || !(index >= 1 && index <= count)) {
    console.error('usage: db-shards.mjs <vitest-list.json> <count> <index> <out-planned.json>');
    process.exit(2);
  }
  const root = process.cwd();
  const listed = JSON.parse(readFileSync(listPath, 'utf8')).map((e) => toRelative(e.file, root));
  const dbFiles = listed.filter((f) => f.endsWith(DB_TEST_SUFFIX));
  if (dbFiles.length === 0)
    throw new Error('Vitest listed no DB test files: refusing an empty plan');
  const weightsUrl = new URL('./db-test-weights.json', import.meta.url);
  const { weights } = JSON.parse(readFileSync(weightsUrl, 'utf8'));
  const shards = planShards(dbFiles, weights, count);
  const mine = shards[index - 1];
  const all = { count, index, dbFiles: [...dbFiles].sort(), shards, files: mine };
  writeFileSync(outPath, JSON.stringify(all, null, 2) + '\n');
  const unknown = dbFiles.filter((f) => typeof weights[f] !== 'number');
  if (unknown.length) console.error(`no measured weight (median used): ${unknown.join(', ')}`);
  console.log(mine.join('\n'));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]))
  main(process.argv.slice(2));
