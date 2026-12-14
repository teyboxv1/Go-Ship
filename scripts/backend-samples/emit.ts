/**
 * CI only: writes the compiled backend of the four Phase 2 sample apps, plus the Supabase
 * stand-in (auth schema and roles), so the `postgres` CI job can run them on a real Postgres
 * with the real pgTAP extension. Usage: npx tsx scripts/backend-samples/emit.ts <out-dir>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  POSTGRES_TEST_SHIM,
  allowsGuestCheckout,
  capabilityProfile,
  compileBackendFiles,
  compileContract,
  compileSecurityTap,
  CONTRACT_COMPILER_VERSION,
  securityManifest,
  supabaseEmitter,
  TEST_MANIFEST_PATH,
  validateContract,
} from '../../packages/core/src';
import { backendContent } from '../../packages/content/src';
import {
  GRANT_FIXTURES,
  withConfirmedGrants,
} from '../../packages/core/src/backend/test-fixtures-grants';
import { SAMPLES } from '../../packages/core/src/backend/test-fixtures';
import { marketplaceSellers } from '../../packages/core/src/backend/test-fixtures-seller';
import { workshop } from '../../packages/core/src/backend/test-fixtures-effects';
import { typedSample } from '../../packages/core/src/backend/test-fixtures-typed';
import { UNFAMILIAR } from '../../packages/core/src/backend/test-fixtures-unfamiliar';
import { KNOWN_SECURITY_GAPS } from '../../packages/core/src/backend/security/known-gaps';

const out = process.argv[2] ?? 'backend-samples-out';

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'shim.sql'), POSTGRES_TEST_SHIM);
// C2-C: the controlled confirmed-grant fixtures run on every stack too (staged activation).
const RUNS = [
  ...[...SAMPLES, marketplaceSellers].map((s) => ({ name: s.name, sample: s, fx: null })),
  ...GRANT_FIXTURES.map((fx) => ({ name: fx.name, sample: fx.sample, fx })),
  // C3-B: drafts that type their rules, so every typed database rule's [INV-n] pgTAP cases run on
  // real pgTAP. C3-D1: with their generated security suites, workshop included (plan §4, §9.8).
  ...[...SAMPLES, ...UNFAMILIAR, workshop].map((s) => ({
    name: `${s.name}-typed`,
    sample: typedSample(s),
    fx: null,
  })),
];
for (const s of RUNS) {
  const caps = capabilityProfile(s.sample.blueprint, s.sample.spec, null);
  const validated = validateContract(
    compileContract({
      spec: s.sample.spec,
      caps,
      selection: { target: 'supabase', reasons: [], blocked: [] },
      guestAllowed: allowsGuestCheckout(s.sample.blueprint),
      draft: s.sample.draft,
    }),
  );
  const contract = s.fx ? withConfirmedGrants(s.fx, validated) : validated;
  const [migration, tests] = compileBackendFiles(contract);
  writeFileSync(join(out, `${s.name}.migration.sql`), migration!.content);
  writeFileSync(join(out, `${s.name}.test.sql`), tests!.content);
  // C2-D: the generated security tests (T-SEC-2 grants, T-SEC-4 functions, held operations).
  writeFileSync(join(out, `${s.name}.security.test.sql`), compileSecurityTap(contract).sql);
  // C3-D1: the documented Supabase policy gaps this suite is known to fail (run.sh: exact match).
  const known = KNOWN_SECURITY_GAPS[s.name];
  if (known?.cases.length)
    writeFileSync(
      join(out, `${s.name}.security.test.known-gaps.txt`),
      `${known.cases.map((x) => `[${x}]`).join('\n')}\n`,
    );
  if (known?.tests?.length)
    writeFileSync(
      join(out, `${s.name}.test.known-gaps.txt`),
      `${known.tests.map((x) => `- ${x}`).join('\n')}\n`,
    );
  const manifest = securityManifest(contract, 'supabase', 1, CONTRACT_COMPILER_VERSION);
  writeFileSync(join(out, `${s.name}.security-manifest.json`), JSON.stringify(manifest, null, 2));
  // C3-E: the pack's test manifest, matched against this run's TAP by security-evidence.ts.
  const tm = supabaseEmitter
    .files(contract, 1, backendContent.runtime)
    .find((f) => f.path === TEST_MANIFEST_PATH);
  if (tm) writeFileSync(join(out, `${s.name}.test-manifest.json`), tm.content);
  console.log(
    `${s.name}: ${contract.entities.length} tables, ${contract.validation.length} checks`,
  );
}
