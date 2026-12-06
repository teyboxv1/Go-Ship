/**
 * Writes three revisions of the barber sample's Laravel backend (C1 checkpoint C: r2 adds a column,
 * a unique, a status value and a table; r3 makes the column required) into <out>/r1, r2, r3. Each
 * pack carries its recorded history, as a real project's would. CI copies them in turn over one
 * Laravel app and runs `artisan migrate` / `migrate:rollback` (run-laravel-chain.sh).
 * Usage: npx tsx scripts/backend-samples/emit-laravel-chain.ts <out>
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
import {
  revisionsOf,
  SECURITY_SNAPSHOT_SQL,
} from '../../packages/core/src/backend/migrate/test-revisions';
import { barber } from '../../packages/core/src/backend/test-fixtures';

const out = process.argv[2] ?? '.tmp-laravel-chain';
const r1 = validateContract(
  compileContract({
    spec: barber.spec,
    caps: capabilityProfile(barber.blueprint, barber.spec, null),
    selection: { target: 'laravel', reasons: [], blocked: [] },
    guestAllowed: allowsGuestCheckout(barber.blueprint),
    draft: barber.draft,
  }),
);
const revs = revisionsOf(r1);
revs.forEach((contract, i) => {
  const history = revs.slice(0, i).map((c, j) => ({ revision: j + 1, contract: c, held: [] }));
  const dir = join(out, `r${i + 1}`);
  rmSync(dir, { recursive: true, force: true });
  for (const f of laravelEmitter.files(contract, i + 1, backendContent.runtime, {
    history,
    held: [],
  })) {
    mkdirSync(dirname(join(dir, f.path)), { recursive: true });
    writeFileSync(join(dir, f.path), f.content);
  }
  console.log(`barber r${i + 1}: written to ${dir}`);
});
// The access snapshot the chain script compares before and after recovery (same as the DB tests).
writeFileSync(join(out, 'security-snapshot.sql'), `${SECURITY_SNAPSHOT_SQL};\n`);
