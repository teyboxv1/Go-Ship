import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { GRANT_FIXTURES, withConfirmedGrants } from '../test-fixtures-grants';
import { marketplaceSellers } from '../test-fixtures-seller';
import { withoutHeld } from '../validate/holds';
import { compileSecurityTap } from './pgtap-security';
import { freshDb, sqlOf, tap, testEngine } from './test-db';
import { MUTATIONS, restoreRevoked, type Mutation } from './test-mutations';

/*
 * C2-D mutation testing of the generated Supabase tests (PGlite locally, Postgres 16 in CI).
 * Each operator weakens the generated migration; a mutant is killed when any generated pgTAP
 * assertion (security.test.sql or backend_contract.test.sql) fails. Every operator must be
 * killed somewhere, and the survivors are exactly the ones recorded below with the reason each
 * is equivalent or cannot be observed; a new survivor fails this test.
 */

const CONTRACTS: { name: string; c: BackendContractContent }[] = [
  ...GRANT_FIXTURES.map((fx) => ({
    name: fx.name,
    c: withConfirmedGrants(fx, compileSample(fx.sample)),
  })),
  ...[...SAMPLES, marketplaceSellers].map((s) => ({ name: s.name, c: compileSample(s) })),
];

const SURVIVOR_REASONS = {
  unreachableGuard:
    'the only guards removed are "Sign in first" (anon has no EXECUTE on the function, so it is unreachable) or link checks on rows every caller may read',
  readableLinks:
    'every linked row (barbers, flights, doctors) is readable by every caller: the link check cannot refuse',
  anonStillRefused:
    'every widened rule still needs a role or an owner a signed-out visitor cannot have (has_role is not executable by anon)',
  noDirectLinkWrite:
    'R-D: no API role may write the linking table directly (its only operation is held), so the removed WITH CHECK is unreachable (an equivalent mutant)',
  hiddenColumnUnprobed:
    'R-D: no write grant is left to widen, only the read grant; the generated suite never reads the hidden cost_price column (a detection gap that was already there, masked on main by the write widening)',
  noReadableListing:
    'no caller may read any listing (browseListings is held), so the shop branch of the offer rule can never hold',
  unfinished:
    'create_booking has TODO lines: no call can run to the end, so its guards cannot be observed until they are filled in',
} as const;

/** Mutation id → fixture → why it survives. */
const SURVIVORS: Record<string, Record<string, string>> = {
  'tenant-check': { marketplace: SURVIVOR_REASONS.noReadableListing },
  'anonymous-allowed': {
    'barber-revoked': SURVIVOR_REASONS.anonStillRefused,
    travel: 'create_booking is already open to signed-out visitors; its tables keep refusing them',
    marketplace: SURVIVOR_REASONS.anonStillRefused,
    // C3-C1: its stock rule is untyped, so placeOrder is held and no place_order ships to open
    // (perfume-grants, whose draft types the rule, still kills this mutant).
    perfume:
      'place_order is held (untyped stock rule): its tables keep refusing signed-out visitors',
  },
  'field-restriction': { perfume: SURVIVOR_REASONS.hiddenColumnUnprobed },
  'rpc-guard': {
    barber: SURVIVOR_REASONS.unreachableGuard,
    travel: SURVIVOR_REASONS.unfinished,
    coffee:
      'place_order has TODO lines (no call runs to the end); its other guards are unreachable or check readable rows',
    clinic: SURVIVOR_REASONS.unreachableGuard,
  },
  'linked-row': {
    'barber-grants': SURVIVOR_REASONS.readableLinks,
    'barber-partial': SURVIVOR_REASONS.readableLinks,
    barber: SURVIVOR_REASONS.readableLinks,
    travel: SURVIVOR_REASONS.readableLinks,
    clinic: SURVIVOR_REASONS.readableLinks,
    marketplace: SURVIVOR_REASONS.noDirectLinkWrite,
    'marketplace-grants': SURVIVOR_REASONS.noDirectLinkWrite,
    'marketplace-sellers': SURVIVOR_REASONS.noDirectLinkWrite,
    perfume: SURVIVOR_REASONS.noDirectLinkWrite,
  },
};

const failing = (lines: string[]) => lines.filter((l) => l.startsWith('not ok'));

/** Does any generated assertion fail on the mutated migration? */
async function killed(c: BackendContractContent, mutated: string): Promise<boolean> {
  const db = await freshDb();
  try {
    await db.exec(mutated);
    const security = await tap(
      db,
      compileSecurityTap(c).sql.replace('create extension if not exists pgtap;', ''),
    );
    if (failing(security).length) return true;
    try {
      return failing(await tap(db, sqlOf(withoutHeld(c)).tests)).length > 0;
    } catch {
      return true; // an assertion statement raised (a refused function, say): the suite fails
    }
  } finally {
    await db.close();
  }
}

const OPERATORS: Mutation[] = [
  ...MUTATIONS,
  {
    id: 'revoked-restored',
    what: 'a revoked grant restored (its policy and its held function)',
    apply: restoreRevoked,
  },
];

describe(`C2-D mutation testing of the generated security tests (${testEngine()})`, () => {
  for (const m of OPERATORS)
    it(`${m.id}: ${m.what}`, async () => {
      const survived: string[] = [];
      let applicable = 0;
      for (const { name, c } of CONTRACTS) {
        if (m.id === 'revoked-restored' && name !== 'barber-revoked') continue;
        const migration = sqlOf(withoutHeld(c)).migration;
        const mutated = m.apply(migration);
        if (mutated === migration) continue;
        applicable++;
        if (!(await killed(c, mutated))) survived.push(name);
      }
      expect(applicable).toBeGreaterThan(0);
      expect(survived.length).toBeLessThan(applicable);
      expect(survived.sort()).toEqual(Object.keys(SURVIVORS[m.id] ?? {}).sort());
    }, 600_000);
});
