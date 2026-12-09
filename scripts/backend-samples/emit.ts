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
  validateContract,
} from '../../packages/core/src';
import {
  GRANT_FIXTURES,
  withConfirmedGrants,
} from '../../packages/core/src/backend/test-fixtures-grants';
import { SAMPLES } from '../../packages/core/src/backend/test-fixtures';
import { marketplaceSellers } from '../../packages/core/src/backend/test-fixtures-seller';
import { typedSample } from '../../packages/core/src/backend/test-fixtures-typed';
import { UNFAMILIAR } from '../../packages/core/src/backend/test-fixtures-unfamiliar';

const out = process.argv[2] ?? 'backend-samples-out';

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'shim.sql'), POSTGRES_TEST_SHIM);
// C2-C: the controlled confirmed-grant fixtures run on every stack too (staged activation).
const RUNS = [
  ...[...SAMPLES, marketplaceSellers].map((s) => ({ name: s.name, sample: s, fx: null })),
  ...GRANT_FIXTURES.map((fx) => ({ name: fx.name, sample: fx.sample, fx })),
  // C3-B: drafts that type their rules, so every typed database rule's [INV-n] pgTAP cases run on
  // real pgTAP (workshop is left out: its fixture fails owner reads on main; T-INV-3 covers it).
  ...[...SAMPLES, ...UNFAMILIAR].map((s) => ({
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
  // C3-B typed runs: their own pgTAP only (review and facility fail allowed-probes on main too).
  if (s.name.endsWith('-typed')) continue;
  // C2-D: the generated security tests (T-SEC-2 grants, T-SEC-4 functions, held operations).
  writeFileSync(join(out, `${s.name}.security.test.sql`), compileSecurityTap(contract).sql);
  const manifest = securityManifest(contract, 'supabase', 1, CONTRACT_COMPILER_VERSION);
  writeFileSync(join(out, `${s.name}.security-manifest.json`), JSON.stringify(manifest, null, 2));
  console.log(
    `${s.name}: ${contract.entities.length} tables, ${contract.validation.length} checks`,
  );
}
