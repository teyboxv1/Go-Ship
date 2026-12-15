/**
 * Writes the generated TypeScript backend of the sample apps into <out>/<sample>/ so its own test
 * suite can run there (CI and local checks). Usage: npx tsx scripts/backend-samples/emit-ts.ts <out> [sample]
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { backendContent } from '../../packages/content/src';
import {
  allowsGuestCheckout,
  capabilityProfile,
  compileContract,
  typescriptEmitter,
  validateContract,
} from '../../packages/core/src';
import {
  GRANT_FIXTURES,
  withConfirmedGrants,
} from '../../packages/core/src/backend/test-fixtures-grants';
import { SAMPLES as BASE } from '../../packages/core/src/backend/test-fixtures';
import { marketplaceSellers } from '../../packages/core/src/backend/test-fixtures-seller';
import { toolLibrary } from '../../packages/core/src/backend/test-fixtures-toollib';
import { typedSample } from '../../packages/core/src/backend/test-fixtures-typed';
import { facility } from '../../packages/core/src/backend/test-fixtures-workflows';
import {
  REVIEW_TEST_ONLY,
  reviewTargets,
} from '../../packages/core/src/backend/test-fixtures-preconditions';

// The seller sample adds tenant-owned operations (shop isolation) and a held operation.
// C2-D: facility adds a reference to another shop's rows (equipment) a write must refuse.
const SAMPLES = [...BASE, marketplaceSellers, facility];

const out = process.argv[2] ?? '.tmp-ts';
const only = process.argv[3];
// C2-C: the controlled confirmed-grant fixtures run on every stack too (staged activation).
const RUNS = [
  ...SAMPLES.map((s) => ({ name: s.name, sample: s, fx: null })),
  ...GRANT_FIXTURES.map((fx) => ({ name: fx.name, sample: fx.sample, fx })),
  // C3-C1: drafts that type their rules, so the capacity and derived triggers ship and their
  // [INV-n] cases run (travel's stay withheld while createBooking fails closed).
  ...BASE.filter((s) => ['perfume', 'travel'].includes(s.name)).map((s) => ({
    name: `${s.name}-typed`,
    sample: typedSample(s),
    fx: null,
  })),
];
// C3-C2 TEST ONLY: review with its two guarded operations generated anyway (Go Ship ships them
// held), so the precondition evaluator and its [INV-n] cases run. Never a shipped pack.
const TEST_ONLY = [
  { name: REVIEW_TEST_ONLY, contract: reviewTargets('typescript') },
  // Personal lists beside a public catalog, a calendar of other people's dates and linked names
  // (the Tool Library's stored draft, its permissions confirmed for the test).
  { name: 'tool-library', contract: toolLibrary('typescript') },
];
for (const t of TEST_ONLY.filter((x) => !only || x.name === only)) {
  const dir = join(out, t.name);
  rmSync(dir, { recursive: true, force: true });
  for (const f of typescriptEmitter.files(t.contract, 1, backendContent.runtime)) {
    mkdirSync(dirname(join(dir, f.path)), { recursive: true });
    writeFileSync(join(dir, f.path), f.content);
  }
  console.log(`${t.name} (test only): written to ${dir}`);
}
for (const s of RUNS.filter((x) => !only || x.name === only)) {
  const caps = capabilityProfile(s.sample.blueprint, s.sample.spec, null);
  const validated = validateContract(
    compileContract({
      spec: s.sample.spec,
      caps,
      selection: { target: 'typescript', variant: 'hono', reasons: [], blocked: [] },
      guestAllowed: allowsGuestCheckout(s.sample.blueprint),
      draft: s.sample.draft,
    }),
  );
  const contract = s.fx ? withConfirmedGrants(s.fx, validated) : validated;
  const dir = join(out, s.name);
  rmSync(dir, { recursive: true, force: true });
  for (const f of typescriptEmitter.files(contract, 1, backendContent.runtime)) {
    mkdirSync(dirname(join(dir, f.path)), { recursive: true });
    writeFileSync(join(dir, f.path), f.content);
  }
  console.log(`${s.name}: written to ${dir}`);
}
