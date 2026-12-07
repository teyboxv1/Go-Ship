import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileBackendFiles } from './compile';
import { asUser, freshDb, sqlOf, uid, type Db } from './compile/test-db';
import { compileSample } from './test-compile';
import { marketplaceSellers } from './test-fixtures-seller';

/*
 * T-SEC-1 (fix plan §6): seller isolation in a tenant app, through the table API (RLS) and the
 * database functions (security definer). Supabase on PGlite here; Postgres 16 and the generated
 * TypeScript / Laravel suites run in CI.
 */

const [sellerA, sellerB, buyer] = [uid(1), uid(2), uid(3)];
const [SA, SB, LA, LB, OA] = [uid(101), uid(102), uid(201), uid(202), uid(301)];

async function seeded(migration: string): Promise<Db> {
  const db = await freshDb();
  await db.exec(migration);
  await db.exec(`
    insert into auth.users (id) values ('${sellerA}'), ('${sellerB}'), ('${buyer}');
    insert into public.user_roles (user_id, role) values ('${sellerA}', 'Seller'), ('${sellerB}', 'Seller');
    insert into public.stores (id, name) values ('${SA}', 'Store A'), ('${SB}', 'Store B');
    insert into public.tenant_members (tenant_id, user_id) values ('${SA}', '${sellerA}'), ('${SB}', '${sellerB}');
    insert into public.listings (id, title, price, status, store_id) values
      ('${LA}', 'Phone A', 100, 'live', '${SA}'), ('${LB}', 'Phone B', 100, 'live', '${SB}');
    insert into public.offers (id, listing_id, amount, buyer_id) values ('${OA}', '${LA}', 90, '${buyer}');`);
  return db;
}

const contract = () => compileSample(marketplaceSellers);
const migrationOf = (c: BackendContractContent) => sqlOf(c).migration;

/** 0 rows changed or seen, or refused by RLS / a function check. */
const refused = (r: Awaited<ReturnType<typeof asUser>>) =>
  'error' in r ? /row-level security|42501|Not allowed|not yours|permission denied/i.test(r.error) : r.count === 0 && r.rows.length === 0;

const PROBES: [string, string][] = [
  ['update store A', `update public.stores set name = 'x' where id = '${SA}'`],
  ['delete store A', `delete from public.stores where id = '${SA}'`],
  ['update listing A', `update public.listings set title = 'x' where id = '${LA}'`],
  ['delete listing A', `delete from public.listings where id = '${LA}'`],
  ['insert a listing into store A', `insert into public.listings (title, price, store_id) values ('x', 1, '${SA}')`],
  ['move own listing into store A', `update public.listings set store_id = '${SA}' where id = '${LB}'`],
  ['change offer A', `update public.offers set amount = 1 where id = '${OA}'`],
  ['read offer A', `select * from public.offers where id = '${OA}'`],
  ['RPC: create a listing in store A', `select public.create_listing('{"store": "${SA}", "title": "x", "price": "1"}'::jsonb)`],
  ['RPC: mark listing A sold', `select public.mark_sold('{"id": "${LA}"}'::jsonb)`],
];

describe('T-SEC-1: seller isolation (marketplace)', () => {
  it('compiles with every seller operation scoped to the store; the unfiltered public browse and the offer are held', () => {
    const c = contract();
    // R1 "Buyers read live listings only" (rls on Listing): an unfiltered public read cannot carry it.
    // C2-D: so buyers read no listing, and an offer could name any (a draft one): held too.
    expect(c.validation.filter((f) => f.status === 'failed').map((f) => f.subject)).toEqual(['browseListings', 'makeOffer']);
    expect(c.policies.filter((p) => p.role === 'Seller').every((p) => p.condition === 'tenant')).toBe(true);
  });

  it('as seller B, every action on store A, its listing or its offer changes and shows nothing', async () => {
    const db = await seeded(migrationOf(contract()));
    for (const [name, sql] of PROBES) {
      const r = await asUser(db, sellerB, sql);
      expect({ name, refused: refused(r) }).toEqual({ name, refused: true });
    }
    // Nothing changed.
    const state = await db.query<{ n: number }>(
      `select count(*)::int as n from public.listings where store_id = '${SA}' and status = 'live' and title = 'Phone A'`,
    );
    expect(state.rows[0]!.n).toBe(1);
    await db.close();
  }, 60_000);

  it('positive controls: seller A acts on their store through table and RPC; the buyer reads their offer', async () => {
    const db = await seeded(migrationOf(contract()));
    const ok = async (user: string, sql: string, rows = 1) => {
      const r = await asUser(db, user, sql);
      expect(r).not.toHaveProperty('error');
      if (!('error' in r)) expect(Math.max(r.count, r.rows.length)).toBe(rows);
    };
    await ok(sellerA, `update public.stores set name = 'A2' where id = '${SA}'`);
    await ok(sellerA, `update public.listings set title = 'A2' where id = '${LA}'`);
    await ok(sellerA, `select * from public.offers where id = '${OA}'`);
    await ok(sellerA, `select public.create_listing('{"store": "${SA}", "title": "x", "price": "1"}'::jsonb)`);
    await ok(sellerA, `select public.mark_sold('{"id": "${LA}"}'::jsonb)`);
    await ok(buyer, `select * from public.offers where id = '${OA}'`);
    await db.close();
  }, 60_000);

  it('mutation: a Seller scope of `all` on stores makes the store probes fail', async () => {
    const c = contract();
    const wide = {
      ...c,
      policies: c.policies.map((p) =>
        p.role === 'Seller' && p.entity === 'Store' ? { ...p, condition: 'all' as const } : p,
      ),
    };
    const db = await seeded(compileBackendFiles(wide)[0]!.content);
    const r = await asUser(db, sellerB, PROBES[0]![1]);
    expect(refused(r)).toBe(false);
    await db.close();
  }, 60_000);

  it('mutation: an RPC row guard of has_role only (the pre-C0 code) lets seller B mark listing A sold', async () => {
    const scoped = `(public.has_role('Seller') and public.is_member("listings"."store_id"))`;
    const migration = migrationOf(contract()).split(scoped).join(`public.has_role('Seller')`);
    const db = await seeded(migration);
    const r = await asUser(db, sellerB, PROBES.at(-1)![1]);
    expect(refused(r)).toBe(false);
    await db.close();
  }, 60_000);
});
