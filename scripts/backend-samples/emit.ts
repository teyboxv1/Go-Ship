/**
 * CI only: writes the compiled backend of the four Phase 2 sample apps, plus the Supabase
 * stand-in (auth schema and roles), so the `postgres` CI job can run them on a real Postgres
 * with the real pgTAP extension. Usage: npx tsx scripts/backend-samples/emit.ts <out-dir>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ToolProfile } from '@go-ship/schemas';
import {
  POSTGRES_TEST_SHIM,
  allowsGuestCheckout,
  capabilityProfile,
  compileBackendFiles,
  compileContract,
  selectTarget,
  validateContract,
} from '../../packages/core/src';
import { SAMPLES } from '../../packages/core/src/backend/test-fixtures';

const out = process.argv[2] ?? 'backend-samples-out';
const supabaseTool = { name: 'CI', backend: { targets: ['supabase'] } } as unknown as ToolProfile;

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'shim.sql'), POSTGRES_TEST_SHIM);
for (const s of SAMPLES) {
  const caps = capabilityProfile(s.blueprint, s.spec, null);
  const contract = validateContract(
    compileContract({
      spec: s.spec,
      caps,
      selection: selectTarget(caps, supabaseTool, null),
      guestAllowed: allowsGuestCheckout(s.blueprint),
      draft: s.draft,
    }),
  );
  const [migration, tests] = compileBackendFiles(contract);
  writeFileSync(join(out, `${s.name}.migration.sql`), migration!.content);
  writeFileSync(join(out, `${s.name}.test.sql`), tests!.content);
  console.log(
    `${s.name}: ${contract.entities.length} tables, ${contract.validation.length} checks`,
  );
}
