/* global process, console, URL */
// Refreshes db-test-weights.json from the pglite shards' Vitest JSON reports (CI only, run by
// hand). Download the `vitest-pglite-*` artifacts of a green run on main, then:
//   node scripts/ci/db-weights.mjs "<source note>" reports/vitest-pglite-*/report.json
// Each weight is the file's measured duration in ms (endTime - startTime).
import { readFileSync, writeFileSync } from 'node:fs';
import { toRelative } from './db-shards.mjs';

const [source, ...reports] = process.argv.slice(2);
if (!source || reports.length === 0) {
  console.error('usage: db-weights.mjs "<source note>" <report.json>...');
  process.exit(2);
}
const weights = {};
for (const path of reports) {
  const report = JSON.parse(readFileSync(path, 'utf8'));
  for (const t of report.testResults ?? []) {
    const rel = toRelative(t.name, process.env.WORKSPACE ?? process.cwd());
    const rootless = rel.replace(/^.*?(?=(packages|apps|tests)\/)/, '');
    weights[rootless] = Math.max(0, Math.round((t.endTime ?? 0) - (t.startTime ?? 0)));
  }
}
const sorted = Object.fromEntries(Object.entries(weights).sort(([a], [b]) => (a < b ? -1 : 1)));
const out = new URL('./db-test-weights.json', import.meta.url);
writeFileSync(out, JSON.stringify({ source, weights: sorted }, null, 2) + '\n');
console.log(`wrote ${Object.keys(sorted).length} weights`);
