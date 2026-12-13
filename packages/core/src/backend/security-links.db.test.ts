import { describe, expect, it } from 'vitest';
import { asUser, freshDb, sqlOf, testEngine, uid, type Db } from './compile/test-db';
import { compileSample } from './test-compile';
import { clinic, marketplace, perfume } from './test-fixtures';
import { marketplaceSellers } from './test-fixtures-seller';
import { review } from './test-fixtures-unfamiliar';
import { facility } from './test-fixtures-workflows';
import { operationBlocks } from './validate';
import type { Sample } from './test-fixture-helpers';

/*
 * C2-D linked-row authorization on a real database (PGlite locally, Postgres 16 in CI): a write
 * that sets a reference must not point at a row the caller may not see — another shop's
 * equipment, another user's address or visit, an unpublished listing. Through the database
 * function (runs as its owner: an explicit check) and the table API (RLS of the referenced table
 * inside the WITH CHECK). Every refusal has a positive control with a row the caller may see.
 * Where no read rule reaches the referenced table, the operation is held (not enforceable).
 */

type R = Awaited<ReturnType<typeof asUser>>;
const refused = (r: R) =>
  'error' in r
    ? /row-level security|permission denied|Not found|Not allowed/i.test(r.error)
    : r.count === 0 && r.rows.length === 0;
const allowed = (r: R) => !('error' in r) && Math.max(r.count, r.rows.length) > 0;

const [U1, U2] = [uid(1), uid(2)];
const [S1, S2, E1, E2, A1, A2, C1, V1, V2] = [
  uid(301),
  uid(302),
  uid(401),
  uid(402),
  uid(601),
  uid(602),
  uid(701),
  uid(801),
  uid(802),
] as const;

async function db(s: Sample, seed: string): Promise<Db> {
  const d = await freshDb();
  await d.exec(sqlOf(compileSample(s)).migration);
  await d.exec(`insert into auth.users (id) values ('${U1}'), ('${U2}');\n${seed}`);
  return d;
}

const check = async (d: Db, who: string, sql: string, ok: boolean) => {
  const r = await asUser(d, who, sql);
  expect({ sql, ok: ok ? allowed(r) : refused(r), r }).toMatchObject({ sql, ok: true });
};

/** R-D: no direct path; refused by privilege before any row check. */
const denied = async (d: Db, sql: string) =>
  expect(await asUser(d, U1, sql)).toEqual({
    error: expect.stringMatching(/^permission denied for table/),
  });
/** The column grant main gave (before R-D), re-added in a test database only. */
const GRANT_BACK = (table: string, cols: string) =>
  `grant insert (${cols}) on public."${table}" to authenticated;`;

describe(`C2-D linked rows (${testEngine()})`, () => {
  it("another shop's equipment: refused through the function and the table", async () => {
    const d = await db(
      facility,
      `insert into public.sites (id, name) values ('${S1}', 'One'), ('${S2}', 'Two');
       insert into public.tenant_members values ('${S1}', '${U1}'), ('${S2}', '${U2}');
       insert into public.equipments (id, name, site_id) values ('${E1}', 'Saw', '${S1}'), ('${E2}', 'Drill', '${S2}');`,
    );
    const reserve = (e: string, day: number) =>
      `select public.reserve_equipment('{"equipment": "${e}", "startsAt": "2030-01-0${day}T10:00:00Z", "endsAt": "2030-01-0${day}T11:00:00Z"}'::jsonb)`;
    const direct = (e: string, day: number) =>
      `insert into public.reservations (equipment_id, starts_at, ends_at) values ('${e}', '2030-02-0${day}T10:00:00Z', '2030-02-0${day}T11:00:00Z') returning id`;
    await check(d, U1, reserve(E1, 1), true);
    await check(d, U1, reserve(E2, 2), false);
    // R-D: reserveEquipment is a function, so the table takes no direct insert at all.
    for (const e of [E1, E2]) await denied(d, direct(e, 3));
    // The linked-row check behind the grant still holds (main's grant, test database only).
    await d.exec(GRANT_BACK('reservations', 'equipment_id, starts_at, ends_at'));
    await check(d, U1, direct(E1, 3), true);
    await check(d, U1, direct(E2, 4), false);
    await check(d, U2, reserve(E2, 5), true);
    await d.close();
  }, 120_000);

  it("another user's address on an order: refused through the table", async () => {
    const d = await db(
      perfume,
      `insert into public.addresses (id, customer_id, city, street) values ('${A1}', '${U1}', 'C', 'S'), ('${A2}', '${U2}', 'C', 'S');`,
    );
    const order = (a: string) =>
      `insert into public.orders (address_id) values ('${a}') returning id`;
    // R-D: placeOrder is a function, so the table takes no direct insert at all.
    for (const a of [A1, A2]) await denied(d, order(a));
    await d.exec(GRANT_BACK('orders', 'address_id'));
    await check(d, U1, order(A1), true);
    await check(d, U1, order(A2), false);
    await d.close();
  }, 120_000);

  it("another patient's visit on a review: refused (the review's own scope checks it)", async () => {
    const d = await db(
      clinic,
      `insert into public.clinics (id, name) values ('${C1}', 'Clinic');
       insert into public.visits (id, clinic_id, starts_at, ends_at, patient_id) values
         ('${V1}', '${C1}', '2030-01-01T10:00:00Z', '2030-01-01T11:00:00Z', '${U1}'),
         ('${V2}', '${C1}', '2030-01-02T10:00:00Z', '2030-01-02T11:00:00Z', '${U2}');`,
    );
    const rate = (v: string) =>
      `insert into public.reviews (visit_id, stars) values ('${v}', 5) returning id`;
    await check(d, U1, rate(V1), true);
    await check(d, U1, rate(V2), false);
    await d.close();
  }, 120_000);

  it('a reference to rows no read rule lets the callers see is held, not enforced', () => {
    const held = (s: Sample) =>
      operationBlocks(compileSample(s))
        .filter((f) => f.code === 'linked-row-unreadable')
        .map((f) => f.subject);
    // Reviewers may not read manuscripts; buyers may not read listings (R1 not enforceable yet).
    expect(held(review)).toEqual(['submitReview']);
    expect(held(marketplace)).toEqual(['makeOffer']);
    expect(held(marketplaceSellers)).toEqual(['makeOffer']);
    // Readable (or scope-checked) references are enforced, not held.
    for (const s of [facility, perfume, clinic]) expect(held(s)).toEqual([]);
  });
});
