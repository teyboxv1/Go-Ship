import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { asUser, freshDb, sqlOf, testEngine, uid, type Db } from './compile/test-db';
import { compileSample } from './test-compile';
import {
  barberGrants,
  marketplaceGrants,
  perfumeGrants,
  withConfirmedGrants,
  type GrantFixture,
} from './test-fixtures-grants';

/*
 * C2-C security on a real database (PGlite locally, Postgres 16 in CI): confirmed grants through
 * the table API (RLS + column grants) and the database functions called directly (RPC bypass
 * attempts), as signed-out visitors, signed-in users without the role, other users and the
 * granted roles. Each refusal has a positive control, so a test cannot pass by refusing all.
 */

type C = BackendContractContent;
type R = Awaited<ReturnType<typeof asUser>>;
const [CUST1, CUST2, NOBODY, BARBER, BUYER] = [uid(1), uid(2), uid(3), uid(4), uid(5)];
const [B1, A1, S1, L1, L2, P1, P2] = [
  uid(100),
  uid(200),
  uid(300),
  uid(400),
  uid(401),
  uid(500),
  uid(501),
];

const activated = (fx: GrantFixture) => withConfirmedGrants(fx, compileSample(fx.sample));
const refused = (r: R) =>
  'error' in r
    ? /row-level security|42501|Not allowed|not yours|permission denied|Only .* can do this|Sign in first/i.test(
        r.error,
      )
    : r.count === 0 && r.rows.length === 0;
const allowed = (r: R) => !('error' in r) && Math.max(r.count, r.rows.length) > 0;

async function db(c: C, seed: string): Promise<Db> {
  const d = await freshDb();
  await d.exec(sqlOf(c).migration);
  await d.exec(
    `insert into auth.users (id) values ${[CUST1, CUST2, NOBODY, BARBER, BUYER].map((u) => `('${u}')`).join(', ')};\n${seed}`,
  );
  return d;
}

const BARBER_SEED = `
  insert into public.user_roles (user_id, role) values ('${CUST1}', 'Customer'), ('${CUST2}', 'Customer'), ('${BARBER}', 'Barber');
  insert into public.barbers (id, name) values ('${B1}', 'Sam');
  insert into public.appointments (id, barber_id, starts_at, ends_at, status, customer_id)
    values ('${A1}', '${B1}', now(), now() + interval '1 hour', 'pending', '${CUST1}');`;
const book = `select public.create_appointment('{"barber": "${B1}", "startsAt": "2030-01-01T10:00:00Z", "endsAt": "2030-01-01T11:00:00Z"}'::jsonb)`;
const confirm = `select public.confirm_appointment('{"id": "${A1}"}'::jsonb)`;

describe(`C2-C barber grants (${testEngine()})`, () => {
  it('only users granted the role act as it; anyone reads the barbers', async () => {
    const d = await db(activated(barberGrants), BARBER_SEED);
    expect(allowed(await asUser(d, CUST2, book))).toBe(true);
    expect(refused(await asUser(d, NOBODY, book))).toBe(true);
    expect(allowed(await asUser(d, NOBODY, `select * from public.barbers`))).toBe(true);
    expect(allowed(await asUser(d, null, `select * from public.barbers`))).toBe(true);
    // A user cannot grant themselves a role.
    const self = await asUser(
      d,
      NOBODY,
      `insert into public.user_roles values ('${NOBODY}', 'Customer')`,
    );
    expect('error' in self).toBe(true);
    await d.close();
    // C0 (no confirmed grant) let any signed-in user book: the role check is the grant's.
    const c0 = await db(compileSample(barberGrants.sample), BARBER_SEED);
    expect(allowed(await asUser(c0, NOBODY, book))).toBe(true);
    await c0.close();
  }, 60_000);

  it("other users' rows stay invisible; the confirmed move is the barber's only", async () => {
    const d = await db(activated(barberGrants), BARBER_SEED);
    const read = `select * from public.appointments where id = '${A1}'`;
    expect(allowed(await asUser(d, CUST1, read))).toBe(true);
    expect(refused(await asUser(d, CUST2, read))).toBe(true);
    for (const who of [CUST1, CUST2, NOBODY, null])
      expect(refused(await asUser(d, who, confirm))).toBe(true);
    // The status column is the function's: a direct update is refused even for the barber.
    const direct = await asUser(
      d,
      BARBER,
      `update public.appointments set status = 'confirmed' where id = '${A1}'`,
    );
    expect(refused(direct)).toBe(true);
    expect(allowed(await asUser(d, BARBER, confirm))).toBe(true);
    // Helpers answer only about the caller and only to signed-in users.
    expect('error' in (await asUser(d, null, `select public.has_role('Barber')`))).toBe(true);
    await d.close();
  }, 60_000);
});

describe(`C2-C marketplace grants (${testEngine()})`, () => {
  const SEED = `
    insert into public.user_roles (user_id, role) values ('${BUYER}', 'Buyer'), ('${CUST1}', 'Seller');
    insert into public.stores (id, name) values ('${S1}', 'Store');
    insert into public.tenant_members (tenant_id, user_id) values ('${S1}', '${CUST1}');
    insert into public.listings (id, title, price, status, store_id) values ('${L1}', 'Phone', 100, 'live', '${S1}');`;
  const offer = (cols: string, vals: string) =>
    `insert into public.offers (listing_id, amount${cols}) values ('${L1}', 90${vals}) returning id`;

  // C2-D: buyers read no listing in this contract (R1 is not enforceable yet), so an offer is
  // refused on any listing. A read rule standing in for R1 (live listings only) is added here to
  // keep the positive control: the offer then works on a live listing, never on a draft one.
  const BUYERS_SEE_LIVE = `create policy test_buyers_live on public.listings for select to authenticated
    using (status = 'live' and public.has_role('Buyer'));
    insert into public.listings (id, title, price, status, store_id) values ('${L2}', 'Draft', 1, 'draft', '${S1}');`;
  const draftOffer = `insert into public.offers (listing_id, amount) values ('${L2}', 90) returning id`;

  it('writes only the grant fields directly, and only with the role', async () => {
    // R-D: makeOffer is held (C2-D), so no operation writes offers directly and the generated
    // migration grants no column of it: every direct offer is refused by privilege. The C2 row
    // checks are still emitted behind the grant; GRANT_BACK adds, in this test database only,
    // the grant main gave, to show those checks still hold (defence in depth).
    const GRANT_BACK = (cols: string) =>
      `grant insert (${cols}) on public.offers to authenticated;`;
    const d = await db(activated(marketplaceGrants), SEED);
    await d.exec(BUYERS_SEE_LIVE);
    for (const sql of [offer('', ''), draftOffer, offer(', note', ", 'call me'")])
      expect(await asUser(d, BUYER, sql)).toEqual({ error: 'permission denied for table offers' });
    await d.exec(GRANT_BACK('listing_id, amount'));
    expect(allowed(await asUser(d, BUYER, offer('', '')))).toBe(true);
    expect(refused(await asUser(d, BUYER, draftOffer))).toBe(true);
    expect(refused(await asUser(d, BUYER, offer(', note', ", 'call me'")))).toBe(true);
    expect(refused(await asUser(d, NOBODY, offer('', '')))).toBe(true);
    await d.close();
    const c0 = await db(compileSample(marketplaceGrants.sample), SEED);
    await c0.exec(BUYERS_SEE_LIVE);
    expect(await asUser(c0, BUYER, offer(', note', ", 'call me'"))).toEqual({
      error: 'permission denied for table offers',
    });
    await c0.exec(GRANT_BACK('listing_id, amount, note'));
    expect(allowed(await asUser(c0, BUYER, offer(', note', ", 'call me'")))).toBe(true);
    expect(refused(await asUser(c0, BUYER, draftOffer))).toBe(true);
    await c0.close();
  }, 60_000);

  it("a member of another shop, or no shop, never touches the store's rows", async () => {
    const d = await db(activated(marketplaceGrants), SEED);
    await d.exec(`insert into public.user_roles values ('${CUST2}', 'Seller')`);
    const probes = [
      `update public.listings set title = 'x' where id = '${L1}'`,
      `update public.stores set name = 'x' where id = '${S1}'`,
      `select * from public.listings where id = '${L1}'`,
      `select public.mark_sold('{"id": "${L1}"}'::jsonb)`,
      `select public.create_listing('{"store": "${S1}", "title": "x", "price": "1"}'::jsonb)`,
    ];
    for (const sql of probes) {
      expect({ sql, refused: refused(await asUser(d, CUST2, sql)) }).toEqual({
        sql,
        refused: true,
      });
      expect({ sql, ok: allowed(await asUser(d, CUST1, sql)) }).toEqual({ sql, ok: true });
    }
    await d.close();
  }, 60_000);
});

describe(`C2-C perfume grants (${testEngine()})`, () => {
  const SEED = `
    insert into public.user_roles (user_id, role) values ('${CUST1}', 'Shopper');
    update public.customers set full_name = 'Ana', email = 'ana@x.test', mobile = '555' where id = '${CUST1}';
    insert into public.perfumes (id, name, price, stock, published, cost_price)
      values ('${P1}', 'Live', 100, 5, true, 40), ('${P2}', 'Draft', 100, 5, false, 40);`;

  it('reads only the grant fields and slices; personal fields are not returned to anyone', async () => {
    const d = await db(activated(perfumeGrants), SEED);
    const names = await asUser(d, null, `select name from public.perfumes order by name`);
    expect('rows' in names && names.rows).toEqual([{ name: 'Live' }]);
    expect(refused(await asUser(d, null, `select cost_price from public.perfumes`))).toBe(true);
    expect(allowed(await asUser(d, CUST1, `select full_name from public.customers`))).toBe(true);
    for (const col of ['email', 'mobile', '*'])
      expect(refused(await asUser(d, CUST1, `select ${col} from public.customers`))).toBe(true);
    await d.close();
  }, 60_000);

  it('places an order with its lines and address only with the role (function called directly)', async () => {
    const d = await db(activated(perfumeGrants), SEED);
    const order = `select public.place_order('{"items": [{"perfume": "${P1}", "quantity": "1"}], "address": {"city": "C", "street": "S"}}'::jsonb)`;
    const ok = await asUser(d, CUST1, order);
    expect(ok).not.toHaveProperty('error');
    for (const who of [NOBODY, null]) expect(refused(await asUser(d, who, order))).toBe(true);
    await d.close();
  }, 60_000);
});
