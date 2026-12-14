/**
 * CI only (C2-D): records what the generated security tests actually showed. For each sample it
 * reads the security manifest Go Ship generated and the runner's results, marks every case
 * executed-passed / executed-failed / not-executed (unsupported cases keep their reason), writes
 * <root>/security-evidence.json and prints the counts per status. Fails when any case failed or
 * did not run. A count is a summary only: each case carries its own status.
 * C3-E: the same run is matched to the pack's test manifest (goship/test-manifest.json): it must
 * report the pack's revision, the generated files must be unedited, and every bound critical
 * rule must be `reported`. A rule the pack does not bind stays held / unsupported / not_verified.
 *
 * Usage: npx tsx scripts/security-evidence.ts supabase <emit.ts out dir>
 *        npx tsx scripts/security-evidence.ts typescript|laravel <dir of sample dirs> [results file name]
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  SecurityManifestSchema,
  SecurityStackSchema,
  TestManifestSchema,
  type ApplicationEvidence,
} from '../packages/schemas/src';
import { applicationEvidence } from '../packages/core/src/backend/evidence';
import {
  againstKnownGaps,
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

/** C3-E: the run matched to the sample's test manifest; any bound rule not reported fails. */
function ruleEvidence(name: string, securityText: string): ApplicationEvidence | null {
  const dir = stack === 'supabase' ? root : join(root, name);
  const path =
    stack === 'supabase'
      ? join(root, `${name}.test-manifest.json`)
      : join(dir, 'goship', 'test-manifest.json');
  if (!existsSync(path)) return null;
  const manifest = TestManifestSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
  const read = (p: string) => (existsSync(p) ? readFileSync(p, 'utf8') : '');
  // Supabase: both suites' TAP (the files are renamed in the out dir, so hashes are not read).
  const output =
    stack === 'supabase'
      ? `${read(join(root, `${name}.test.tap`))}\n${securityText}`
      : securityText;
  const snapshot =
    stack === 'supabase'
      ? null
      : {
          files: manifest.files
            .filter((f) => existsSync(join(dir, f.path)))
            .map((f) => ({ path: f.path, content: read(join(dir, f.path)) })),
          dependencies: {},
          skipped: 0,
          truncated: false,
        };
  const ev = applicationEvidence({
    manifest,
    snapshot,
    output,
    source: { kind: 'pasted' },
    artifacts: 'not_validated',
    held: [],
  });
  const states: Record<string, number> = {};
  for (const r of ev.rules) states[r.state] = (states[r.state] ?? 0) + 1;
  console.log(`  rules r${ev.revision} (output ${ev.binding.revision}): ${JSON.stringify(states)}`);
  const broken = ev.binding.files.filter((f) => f.state === 'edited' || f.state === 'missing');
  const unbound = manifest.rules.filter(
    (r) => r.generation === 'bound' && ev.rules.find((x) => x.id === r.id)?.state !== 'reported',
  );
  for (const f of broken) console.log(`  FILE ${f.state.toUpperCase()} ${f.path}`);
  for (const r of unbound)
    console.log(`  RULE NOT REPORTED ${r.id}: ${ev.rules.find((x) => x.id === r.id)?.detail}`);
  if (ev.binding.revision !== 'match') console.log(`  REVISION ${ev.binding.revision}`);
  bad += broken.length + unbound.length + (ev.binding.revision === 'match' ? 0 : 1);
  return ev;
}

const all = samples.map((s) => {
  const manifest = SecurityManifestSchema.parse(JSON.parse(readFileSync(s.manifest, 'utf8')));
  const text = existsSync(s.results) ? readFileSync(s.results, 'utf8') : '';
  const results = stack === 'supabase' ? parseTap(text) : parseJunit(text);
  const merged = withEvidence(manifest, stack, results);
  const counts = evidenceCounts(merged);
  console.log(`${stack} ${s.name}: ${JSON.stringify(counts)}`);
  const failed: string[] = [];
  for (const k of merged.cases)
    for (const e of k.evidence.filter(
      (x) => x.status === 'executed-failed' || x.status === 'not-executed',
    )) {
      if (e.status === 'executed-failed') failed.push(k.id);
      else bad++;
      console.log(
        `  ${e.status.toUpperCase()} ${k.id} (${k.expect}: ${k.probe}) tests=${JSON.stringify(e.tests)}`,
      );
    }
  // C3-D1: a documented Supabase policy gap (security/known-gaps) is still recorded as failed in
  // the evidence; any other failure, or a known gap that no longer fails, fails the run.
  const gaps =
    stack === 'supabase' ? againstKnownGaps(s.name, failed) : { unexpected: failed, missing: [] };
  bad += gaps.unexpected.length + gaps.missing.length;
  for (const id of failed.filter((x) => !gaps.unexpected.includes(x)))
    console.log(`  KNOWN GAP ${id} (docs/audits/2026-12-c3d1-checkpoint.md §5)`);
  for (const id of gaps.missing)
    console.log(`  KNOWN GAP NO LONGER FAILS ${id}: update the ledger`);
  const rules = ruleEvidence(s.name, text);
  return { sample: s.name, manifest: merged, ...(rules ? { rules } : {}) };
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
