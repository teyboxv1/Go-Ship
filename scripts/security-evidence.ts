/**
 * CI only (C2-D): records what the generated security tests actually showed. For each sample it
 * reads the security manifest Go Ship generated and the runner's results, marks every case
 * executed-passed / executed-failed / not-executed (unsupported cases keep their reason), writes
 * <root>/security-evidence.json and prints the counts per status. Fails when any case failed or
 * did not run. A count is a summary only: each case carries its own status.
 *
 * Usage: npx tsx scripts/security-evidence.ts supabase <emit.ts out dir>
 *        npx tsx scripts/security-evidence.ts typescript|laravel <dir of sample dirs> [results file name]
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SecurityManifestSchema, SecurityStackSchema } from '../packages/schemas/src';
import {
  evidenceCounts,
  parseJunit,
  parseTap,
  withEvidence,
} from '../packages/core/src/backend/security';

const stack = SecurityStackSchema.parse(process.argv[2]);
const root = process.argv[3]!;
const resultsName = process.argv[4] ?? 'junit.xml';

const samples =
  stack === 'supabase'
    ? readdirSync(root)
        .filter((f) => f.endsWith('.security-manifest.json'))
        .map((f) => {
          const name = f.replace('.security-manifest.json', '');
          return {
            name,
            manifest: join(root, f),
            results: join(root, `${name}.security.test.tap`),
          };
        })
    : readdirSync(root, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => ({
          name: d.name,
          manifest: join(root, d.name, 'goship', 'security-manifest.json'),
          results: join(root, d.name, resultsName),
        }))
        .filter((s) => existsSync(s.manifest));

let bad = 0;
const all = samples.map((s) => {
  const manifest = SecurityManifestSchema.parse(JSON.parse(readFileSync(s.manifest, 'utf8')));
  const text = existsSync(s.results) ? readFileSync(s.results, 'utf8') : '';
  const results = stack === 'supabase' ? parseTap(text) : parseJunit(text);
  const merged = withEvidence(manifest, stack, results);
  const counts = evidenceCounts(merged);
  console.log(`${stack} ${s.name}: ${JSON.stringify(counts)}`);
  for (const k of merged.cases)
    for (const e of k.evidence.filter(
      (x) => x.status === 'executed-failed' || x.status === 'not-executed',
    )) {
      bad++;
      console.log(
        `  ${e.status.toUpperCase()} ${k.id} (${k.expect}: ${k.probe}) tests=${JSON.stringify(e.tests)}`,
      );
    }
  return { sample: s.name, manifest: merged };
});
// C2-E: why the unsupported cases have no test, in the three kinds a person can act on.
const kinds: Record<string, number> = {};
for (const { manifest } of all)
  for (const k of manifest.cases)
    for (const e of k.evidence.filter((x) => x.status === 'unsupported'))
      kinds[e.category ?? 'untested'] = (kinds[e.category ?? 'untested'] ?? 0) + 1;
console.log(`${stack} unsupported by kind: ${JSON.stringify(kinds)}`);
writeFileSync(join(root, 'security-evidence.json'), `${JSON.stringify(all, null, 2)}\n`);
if (!samples.length) {
  console.error('No security manifest found: nothing was checked.');
  process.exit(1);
}
process.exit(bad ? 1 : 0);
