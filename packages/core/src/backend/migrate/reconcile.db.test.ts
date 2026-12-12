import { describe, expect, it } from 'vitest';
import { asUser, freshDb, testEngine, type Db } from '../compile/test-db';
import { compileSample } from '../test-compile';
import { perfume } from '../test-fixtures-commerce';
import { typedSample } from '../test-fixtures-typed';
import { supabaseEmitter } from '../stacks';
import { rollbackPath } from './versions';

/*
 * T-RECON-1 (C3-C1, plan §9.2–9.3): turning stock protection on over a database that already sold
 * stock. r1 is perfume as deployed before C3-C (no capacity rule); r2 adds it. The r2 migration
 * refuses until the owner records what the counter means; it never rewrites history, never
 * subtracts twice, says the protection is NOT active while refused, and a rollback keeps it on.
 */

const r1 = compileSample(perfume);
const r2 = compileSample(typedSample(perfume));
const rev = (revision: number, contract: typeof r1) => ({ revision, contract, held: [] });
const pack1 = supabaseEmitter.files(r1, 1, undefined);
const pack2 = supabaseEmitter.files(r2, 2, undefined, { history: [rev(1, r1)], held: [] });
const migrations = (files: typeof pack1) =>
  files
    .filter((f) => f.path.startsWith('supabase/migrations/'))
    .sort((a, b) => a.path.localeCompare(b.path));
const file = (path: string) => pack2.find((f) => f.path === path)!.content;
const ART = 'goship_capacity_order_items_perfume_id';
const script = (mode: string) => file(`goship/reconcile/${ART}.${mode}.sql`);

const [U, P, O, ADDR] = [
  '00000000-0000-4000-8000-00000000000b',
  '00000000-0000-4000-8000-000000000101',
  '00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000301',
];

/** r1 deployed with one product (stock `stock`) and one order line of `sold` already placed. */
async function deployed(stock: number, sold: number): Promise<Db> {
  const db = await freshDb();
  for (const f of migrations(pack1)) await db.exec(f.content);
  await db.exec(`insert into auth.users (id, email) values ('${U}', 'b@test.local');
    insert into public.perfumes (id, name, price, stock, published) values ('${P}', 'Oud', 1000, ${stock}, true);
    insert into public.addresses (id, city, street, customer_id) values ('${ADDR}', 'C', 'S', '${U}');
    insert into public.orders (id, address_id, shopper_id) values ('${O}', '${ADDR}', '${U}');
    insert into public.order_items (order_id, perfume_id, quantity, name, unit_price) values ('${O}', '${P}', ${sold}, 'Oud', 1000);`);
  return db;
}

const push2 = async (db: Db) => {
  for (const f of migrations(pack2)) await db.exec(f.content);
};
const one = async (db: Db, sql: string) => Object.values((await db.query(sql)).rows[0] ?? {})[0];
const stock = (db: Db) => one(db, `select stock from public.perfumes where id = '${P}'`);
const ledger = async (db: Db) =>
  (
    await db.query<{ revision: number }>(
      'select revision from public.goship_revisions order by revision',
    )
  ).rows.map((r) => r.revision);
const line = (q: number) =>
  `insert into public.order_items (order_id, perfume_id, quantity, name) values ('${O}', '${P}', ${q}, 'Oud')`;
/** Runs a reconcile script; when it refuses, its open transaction is rolled back (as psql does). */
const run = (db: Db, sql: string) =>
  db.exec(sql).catch(async (e: unknown) => {
    await db.exec('rollback');
    throw e;
  });

describe(`T-RECON-1 existing inventory (${testEngine()})`, () => {
  it('ships both scripts and a README that says the protection is not active until applied', () => {
    expect(script('remaining-now')).toContain('nothing changes');
    expect(script('subtract-sold')).toContain('subtracted once');
    expect(file('goship/reconcile/README.md')).toContain('the protection is NOT active');
    expect(file(rollbackPath(2))).toContain('KEEPS the capacity');
  });

  it('refuses over sold stock, leaves r1 visibly in place, then subtract-sold turns it on once', async () => {
    const db = await deployed(10, 3);
    await expect(push2(db)).rejects.toThrow(/already used .*NOT active/s);
    expect(await ledger(db)).toEqual([1]);
    expect(await stock(db)).toBe(10);
    await run(db, script('subtract-sold'));
    await run(db, script('subtract-sold')); // idempotent: never subtracts twice
    expect(await stock(db)).toBe(7);
    await push2(db);
    expect(await ledger(db)).toEqual([1, 2]);
    expect(await one(db, 'select count(*)::int from public.order_items')).toBe(1); // history kept
    await expect(db.exec(line(8))).rejects.toThrow(/not enough left/);
    await db.exec(line(7));
    expect(await stock(db)).toBe(0);
    // Too late to reconcile: it would count rows twice.
    await expect(run(db, script('remaining-now'))).rejects.toThrow(/already active/);
    // Rolling back r2 keeps the protection; re-applying r2 is safe.
    // An order cannot be deleted to hand its stock back silently (the cascade reaches its lines).
    await expect(db.exec(`delete from public.orders where id = '${O}'`)).rejects.toThrow(/INV-1/);
    await db.exec(file(rollbackPath(2)));
    await expect(db.exec(line(1))).rejects.toThrow(/not enough left/);
    // After the rollback (which never re-creates functions) ordering through place_order cannot oversell either.
    await db.exec(`update public.perfumes set stock = 1 where id = '${P}'`);
    const order = (q: number) =>
      `select public.place_order('{"address": {"city": "C", "street": "S"}, "items": [{"perfume": "${P}", "quantity": ${q}}]}'::jsonb)`;
    expect(await asUser(db, U, order(2))).toMatchObject({
      error: expect.stringMatching(/not enough left/),
    });
    expect('error' in (await asUser(db, U, order(1)))).toBe(false);
    await push2(db);
    expect(await stock(db)).toBe(1); // re-applying r2 never subtracts again
    await db.close();
  }, 180_000);

  it('remaining-now keeps the counter as it is', async () => {
    const db = await deployed(10, 3);
    await run(db, script('remaining-now'));
    await push2(db);
    expect(await stock(db)).toBe(10);
    await db.exec(line(10));
    await expect(db.exec(line(1))).rejects.toThrow(/not enough left/);
    await db.close();
  }, 180_000);

  it('subtract-sold refuses (and changes nothing) when a counter would go below 0', async () => {
    const db = await deployed(2, 3);
    await expect(run(db, script('subtract-sold'))).rejects.toThrow(/below 0 for: /);
    expect(await stock(db)).toBe(2);
    // The refused script rolled back as a whole: not even its table was created.
    expect(await one(db, "select to_regclass('public.goship_reconciliations') is null")).toBe(true);
    await expect(push2(db)).rejects.toThrow(/NOT active/);
    await db.close();
  }, 180_000);

  it('the other script run by mistake afterwards changes nothing (the first choice stands)', async () => {
    const db = await deployed(10, 3);
    await run(db, script('subtract-sold'));
    await run(db, script('remaining-now'));
    expect(await stock(db)).toBe(7);
    expect(await one(db, 'select mode from public.goship_reconciliations')).toBe('subtract-sold');
    await db.close();
  }, 180_000);

  it('a caller cannot record a choice (or read one) to skip the check', async () => {
    const db = await deployed(10, 3);
    await expect(push2(db)).rejects.toThrow(/NOT active/);
    await run(
      db,
      script('remaining-now').replace(/insert into public\.goship_reconciliations[^;]*;/, ''),
    );
    for (const [who, sql] of [
      [
        U,
        "insert into public.goship_reconciliations (artifact, rules, mode) values ('goship_capacity_order_items_perfume_id', 'INV-1', 'remaining-now')",
      ],
      [null, 'select * from public.goship_reconciliations'],
      [U, 'select * from public.goship_reconciliations'],
    ] as const)
      expect(await asUser(db, who, sql)).toMatchObject({
        error: expect.stringMatching(/permission denied/),
      });
    await expect(push2(db)).rejects.toThrow(/NOT active/); // still refused: nothing was recorded
    expect(await ledger(db)).toEqual([1]);
    await db.close();
  }, 180_000);

  it('a fresh database needs no reconciliation', async () => {
    const db = await freshDb();
    await push2(db);
    expect(await ledger(db)).toEqual([2]);
    await db.close();
  }, 180_000);
});
