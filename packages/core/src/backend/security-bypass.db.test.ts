import { describe, expect, it } from 'vitest';
import { asUser, freshDb, sqlOf, testEngine } from './compile/test-db';
import { compileSample } from './test-compile';
import { BARBER, MARKETPLACE, SUPABASE_DEFAULTS, USERS, type Probe } from './test-fixtures-bypass';
import { PERFUME } from './test-fixtures-bypass-perfume';
import {
  barberGrants,
  marketplaceGrants,
  perfumeGrants,
  withConfirmedGrants,
  type GrantFixture,
} from './test-fixtures-grants';
import { heldOperations } from './validate';

/*
 * C2-C RPC / direct-table bypass audit on a real database (PGlite locally, Postgres 16 in CI),
 * with Supabase's default privileges: every executable database-function operation of the
 * confirmed-grant fixtures, then the same change made directly on its tables by the same user.
 * What only the function enforces (status moves, server-set values, nested rows, idempotency,
 * linked-row visibility) must not be reachable through the tables; legitimate table writes on
 * the same tables keep working.
 */

type R = Awaited<ReturnType<typeof asUser>>;
// A refusal by privileges, RLS (no row matched), a constraint or the function (a typo is not).
const REFUSAL =
  /row-level security|permission denied|Not allowed|Not found|exclusion constraint|cannot move|^goship:INV-\d+: \w+ rows are created only through their operation$/i;
const refused = (r: R) =>
  'error' in r ? REFUSAL.test(r.error) : r.count === 0 && r.rows.length === 0;
const allowed = (r: R) => !('error' in r) && Math.max(r.count, r.rows.length) > 0;

const CASES: [GrantFixture, { seed: string; probes: Probe[] }][] = [
  [barberGrants, BARBER],
  [marketplaceGrants, MARKETPLACE],
  [perfumeGrants, PERFUME],
];

async function run(fx: GrantFixture, seed: string, probes: Probe[]) {
  const c = withConfirmedGrants(fx, compileSample(fx.sample));
  const d = await freshDb();
  await d.exec(SUPABASE_DEFAULTS);
  await d.exec(sqlOf(c).migration);
  await d.exec(
    `insert into auth.users (id) values ${USERS.map((u) => `('${u}')`).join(', ')};\n${seed}`,
  );
  const out: { probe: string; ok: boolean; result: R }[] = [];
  for (const p of probes) {
    const result = await asUser(d, p.who, p.sql);
    out.push({ probe: `${p.op}: ${p.name}`, ok: p.ok ? allowed(result) : refused(result), result });
  }
  await d.close();
  return { c, out };
}

describe(`C2-C RPC / direct-table bypass (${testEngine()})`, () => {
  for (const [fx, { seed, probes }] of CASES)
    it(`${fx.name}: function-only rules cannot be bypassed through the tables`, async () => {
      const { c, out } = await run(fx, seed, probes);
      // Every executable function operation of the fixture is audited.
      const held = heldOperations(c);
      const rpcs = c.operations.filter((o) => o.transport === 'rpc' && !held.has(o.id));
      expect(rpcs.map((o) => o.id).sort()).toEqual(
        [...new Set(probes.filter((p) => p.name.startsWith('function')).map((p) => p.op))].sort(),
      );
      for (const o of out)
        expect({ probe: o.probe, ok: o.ok, result: o.result }).toMatchObject({ ok: true });
    }, 180_000);

  it('the table insert sets what the function sets (pending, the caller as owner, draft)', async () => {
    const { out } = await run(
      barberGrants,
      BARBER.seed,
      BARBER.probes.filter((p) => p.name === 'table insert as the function would'),
    );
    expect(out[0]!.result).toMatchObject({ rows: [{ status: 'pending', customer_id: USERS[1] }] });
    const listing = await run(
      marketplaceGrants,
      MARKETPLACE.seed,
      MARKETPLACE.probes.filter((p) => p.name === 'table insert as the function would'),
    );
    expect(listing.out[0]!.result).toMatchObject({ rows: [{ status: 'draft' }] });
  }, 120_000);

  it('a snapshot is copied only from a row the caller may read (published perfumes)', async () => {
    const { out } = await run(perfumeGrants, PERFUME.seed, PERFUME.probes.slice(0, 2));
    const [ok, hidden] = out;
    expect(ok!.result).toMatchObject({
      rows: [{ '?column?': [{ name: 'Live', unit_price: 100 }] }],
    });
    expect(hidden!.result).toEqual({ error: expect.stringMatching(/Not found: a Perfume/) });
  }, 120_000);
});
