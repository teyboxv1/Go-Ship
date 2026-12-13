import { describe, expect, it } from 'vitest';
import { compileSample } from '../../test-compile';
import { perfume } from '../../test-fixtures';
import { SUPABASE_DEFAULTS } from '../../test-fixtures-bypass';
import { perfumeGrants, withConfirmedGrants } from '../../test-fixtures-grants';
import { typedSample } from '../../test-fixtures-typed';
import { withoutHeld } from '../../validate/holds';
import { asUser, freshDb, sqlOf, testEngine, uid, type Db } from '../test-db';

/*
 * T-TRUSTED-WRITE (C3-C1 merge gate): the shipped typed perfume migration (containment, and with
 * confirmed grants) on a real database (PGlite locally, Postgres 16 in CI). The trusted path is
 * "not an API role" (current_user), so nothing a caller sends or sets can claim it: a shopper
 * cannot write order lines directly (the snapshot trigger fills nothing for them), spoof the gate
 * by role, setting or a direct call of a trigger function, change stock or prices, or order an
 * unpublished perfume, and the hidden perfume is refused exactly like a missing one. Positive
 * controls: place_order works and takes stock at the live price; the owner path is trusted.
 */

type R = Awaited<ReturnType<typeof asUser>>;
const [U, P, HIDDEN, AD, O] = [uid(1), uid(500), uid(501), uid(600), uid(700)];
const ok = (r: R) => !('error' in r) && Math.max(r.count, r.rows.length) > 0;
const err = (r: R) => ('error' in r ? r.error : '');
const order = (perfume: string, quantity: number, extra = {}) =>
  `select public.place_order('${JSON.stringify({ items: [{ perfume, quantity, unitPrice: 0, unit_price: 0 }], address: { city: 'C', street: 'S' }, ...extra })}'::jsonb)->'items'`;
/** A line with only the columns the API role may insert: the trigger itself must refuse it. */
const line = `insert into public.order_items (perfume_id, quantity) values ('${P}', 1) returning id`;
const fullLine = `insert into public.order_items (order_id, perfume_id, quantity, name, unit_price) values ('${O}', '${P}', 1, 'x', 0)`;
const stock = `select stock from public.perfumes where id = '${P}'`;

const CONTRACTS = [
  ['perfume-typed', compileSample(typedSample(perfume))],
  ['perfume-grants', withConfirmedGrants(perfumeGrants, compileSample(perfumeGrants.sample))],
] as const;

async function deployed(sql: string): Promise<Db> {
  const db = await freshDb();
  await db.exec(SUPABASE_DEFAULTS);
  await db.exec(sql);
  await db.exec(`insert into auth.users (id) values ('${U}');
    insert into public.user_roles values ('${U}', 'Shopper');
    insert into public.perfumes (id, name, price, stock, published)
      values ('${P}', 'Live', 100, 5, true), ('${HIDDEN}', 'Secret', 999, 0, false);
    insert into public.addresses (id, customer_id, city, street) values ('${AD}', '${U}', 'C', 'S');
    insert into public.orders (id, address_id, shopper_id) values ('${O}', '${AD}', '${U}');`);
  return db;
}

describe(`T-TRUSTED-WRITE: direct paths of the stock and price triggers (${testEngine()})`, () => {
  for (const [name, c] of CONTRACTS)
    it(`${name}: no direct write, no spoofed trust; the order function still works`, async () => {
      const db = await deployed(sqlOf(withoutHeld(c)).migration);
      const as = (sql: string) => asUser(db, U, sql);
      const one = async (sql: string) => Object.values((await db.query(sql)).rows[0] ?? {})[0];
      try {
        // Positive control: the function takes stock and snapshots the live price (payload ignored).
        const placed = await as(`${order(P, 2)} as items`);
        expect(ok(placed), err(placed)).toBe(true);
        expect(JSON.stringify(placed)).toMatch(/"unit_price":\s*100\b/);
        expect(await as(`${order(P, 2)}; ${stock}`)).toMatchObject({ rows: [{ stock: 3 }] });

        // A shopper cannot write a line directly (with or without the price the trigger copies).
        // R-D: placeOrder is a function, so order_items takes no direct insert (privilege).
        expect(err(await as(line))).toBe('permission denied for table order_items');
        expect(err(await as(fullLine))).toBe('permission denied for table order_items');
        // Behind the grant, the trigger still refuses it: main's grant re-added (this test only).
        await db.exec('grant insert (perfume_id, quantity) on public.order_items to authenticated');
        const api = /^goship:INV-1: order_items rows are created only through their operation$/;
        expect(err(await as(line))).toMatch(api);
        expect(err(await as(fullLine))).toMatch(/permission denied|only through their operation/);
        // Nothing a caller can set claims the trusted path: a forged JWT role claim, and the two
        // switches that skip triggers (both need the owner or a superuser as the current role).
        // SET ROLE is not listed: API callers cannot send it (PostgREST connects as authenticator,
        // which is not a member of the owner), and this harness connects as a superuser.
        for (const spoof of [
          "select set_config('request.jwt.claim.role', 'service_role', true)",
          'set local session_replication_role = replica',
          'alter table public.order_items disable trigger all',
        ]) {
          const r = await as(`${spoof}; ${line}`);
          expect(ok(r), `${spoof}: ${err(r)}`).toBe(false);
          expect(err(r), spoof).toMatch(
            /permission denied|must be owner|only through their operation|not allowed/i,
          );
        }
        // Every Go Ship trigger function is closed to the API roles (no direct call).
        const fns = await db.query<{ f: string; a: boolean; b: boolean }>(
          `select p.proname as f, has_function_privilege('authenticated', p.oid, 'execute') as a,
                  has_function_privilege('anon', p.oid, 'execute') as b
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prorettype = 'trigger'::regtype and p.proname like 'goship_%'`,
        );
        expect(fns.rows.length).toBeGreaterThan(0);
        expect(fns.rows.filter((x) => x.a || x.b)).toEqual([]);

        // Stock and prices cannot be changed directly.
        for (const sql of [
          `update public.perfumes set stock = 999 where id = '${P}' returning id`,
          `update public.perfumes set price = 0 where id = '${P}' returning id`,
          `update public.order_items set unit_price = 0 where order_id = '${O}' returning id`,
        ])
          expect(ok(await as(sql)), sql).toBe(false);
        expect(await one(stock)).toBe(5);

        // An unpublished perfume is refused exactly like one that does not exist (no stock leak).
        const hidden = err(await as(order(HIDDEN, 1)));
        expect(hidden).toMatch(/^Not found/);
        expect(err(await as(order(uid(999), 1)))).toBe(hidden);
        expect(
          ok(await asUser(db, null, `select 1 from public.perfumes where id = '${HIDDEN}'`)),
        ).toBe(false);

        // Positive control: the owner path (migrations, reconciliation) is trusted and takes stock.
        await db.exec(fullLine);
        expect(await one(stock)).toBe(4);
      } finally {
        await db.close();
      }
    }, 120_000);
});
