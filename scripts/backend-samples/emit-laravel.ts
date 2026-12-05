/**
 * Writes the generated Laravel backend files of the sample apps into <out>/<sample>/; copy them over a
 * Laravel app to run their Pest suite (CI and local checks).
 * Usage: npx tsx scripts/backend-samples/emit-laravel.ts <out> [sample]
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { backendContent } from '../../packages/content/src';
import {
  allowsGuestCheckout,
  capabilityProfile,
  compileContract,
  laravelEmitter,
  validateContract,
} from '../../packages/core/src';
import { SAMPLES as BASE } from '../../packages/core/src/backend/test-fixtures';
import { marketplaceSellers } from '../../packages/core/src/backend/test-fixtures-seller';

// The seller sample adds tenant-owned operations (shop isolation) and a held operation.
const SAMPLES = [...BASE, marketplaceSellers];

const out = process.argv[2] ?? '.tmp-laravel';
const only = process.argv[3];
for (const s of SAMPLES.filter((x) => !only || x.name === only)) {
  const caps = capabilityProfile(s.blueprint, s.spec, null);
  const contract = validateContract(
    compileContract({
      spec: s.spec,
      caps,
      selection: { target: 'laravel', reasons: [], blocked: [] },
      guestAllowed: allowsGuestCheckout(s.blueprint),
      draft: s.draft,
    }),
  );
  const dir = join(out, s.name);
  rmSync(dir, { recursive: true, force: true });
  for (const f of laravelEmitter.files(contract, 1, backendContent.runtime)) {
    mkdirSync(dirname(join(dir, f.path)), { recursive: true });
    writeFileSync(join(dir, f.path), f.content);
  }
  console.log(`${s.name}: written to ${dir}`);
}
