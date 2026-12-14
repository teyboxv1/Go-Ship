import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asUser, freshDb, sqlOf, testEngine, uid, type Db } from '../compile/test-db';
import { compileRpcs } from '../compile/rpc';
import { heldOf } from '../decisions/test-decide';
import { compileSample } from '../test-compile';
import { travel } from '../test-fixtures';
import { typedSample } from '../test-fixtures-typed';
import { filledOperations } from './c3d3-evidence';

/*
 * C3-D3 acceptance (plan §2.4, §9.7) on a real database (PGlite locally, Postgres 16 in CI):
 * travel createBooking through its generated function. It works for a guest and a traveler; the
 * total is the flight's price whatever the caller sends; seats are taken and never go below 0; a
 * refused call rolls back whole; a flight the caller cannot see is refused; and every direct table
 * path stays refused, including inserts that now carry every NOT NULL column. The untyped travel
 * app (no typed rules) still fails closed: rules/legacy-live.db.test.ts.
 */

type R = Awaited<ReturnType<typeof asUser>>;
const [A, B] = [uid(1), uid(2)];
const [F, F2] = [uid(100), uid(101)];
const ok = (r: R) => !('error' in r) && Math.max(r.count, r.rows.length) > 0;
const c = compileSample(typedSample(travel));
let db: Db;

/** Runs `sql` as `user` (null: a guest) and commits, unlike asUser (which always rolls back). */
async function commitAs(user: string | null, sql: string): Promise<R> {
  const who = user
    ? `set local role authenticated; select set_config('request.jwt.claim.sub', '${user}', true);`
    : 'set local role anon;';
  try {
    const r = await db.exec(`begin; ${who} ${sql}; commit;`);
    const last = r.at(-2)!;
    return { rows: last.rows as Record<string, unknown>[], count: last.affectedRows ?? 0 };
  } catch (e) {
    await db.exec('rollback').catch(() => undefined);
    return { error: (e as Error).message };
  }
}

const book = (flight: string, extra = '', key = 'null') =>
  `select public.create_booking('{"flight": "${flight}", "email": "a@x.test"${extra}}'::jsonb, ${key}) as b`;
const one = async (sql: string) => Object.values((await db.query(sql)).rows[0]!)[0];
const seats = (f: string) => one(`select seats_left from public.flights where id = '${f}'`);
const count = () => one(`select count(*)::int from public.bookings`);

beforeAll(async () => {
  db = await freshDb();
  await db.exec(sqlOf(c).migration);
  await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}');
    insert into public.user_roles (user_id, role) values ('${A}', 'Traveler'), ('${B}', 'Traveler');
    insert into public.flights (id, origin, destination, depart_date, price, seats_left)
      values ('${F}', 'A', 'B', '2031-05-10', 50000, 3), ('${F2}', 'A', 'C', '2031-05-11', 7000, 1);`);
}, 60_000);
afterAll(() => db?.close());

describe(`C3-D3 travel createBooking (${testEngine()})`, () => {
  it('is released by the shipped derived trigger, with no hold and no TODO left', () => {
    expect(heldOf(c)).not.toContain('createBooking');
    expect(filledOperations(c).map((o) => o.id)).toEqual(['createBooking']);
    const fn = compileRpcs(c).find((r) => r.operation === 'createBooking')!;
    expect(fn.complete).toBe(true);
    expect(fn.sql).not.toMatch(/TODO/);
    expect(fn.sql).toContain('filled by the goship_derived_bookings_total trigger (INV-2)');
  });

  it('a guest and a traveler book; the total is the price, never the caller’s', async () => {
    const forged = [
      ', "total": 1',
      ', "total": 0',
      ', "total": -5',
      `, "traveler_id": "${B}"`,
    ] as const;
    expect(ok(await commitAs(null, book(F, forged[0])))).toBe(true);
    expect(ok(await commitAs(A, book(F, forged[1] + forged[3])))).toBe(true);
    expect(await seats(F)).toBe(1);
    const rows = await db.query<{ total: number; traveler_id: string | null }>(
      `select total::int, traveler_id from public.bookings where flight_id = '${F}' order by traveler_id nulls first`,
    );
    expect(rows.rows).toEqual([
      { total: 50000, traveler_id: null },
      { total: 50000, traveler_id: A },
    ]);
  });

  it('the last seat is taken once; a refused call rolls back whole', async () => {
    expect(ok(await commitAs(B, book(F2, ', "total": 1', "'k-1'")))).toBe(true);
    expect(await seats(F2)).toBe(0);
    const before = await count();
    const refused = await commitAs(A, book(F2, '', "'k-2'"));
    expect(refused).toEqual({ error: 'goship:INV-1: not enough left' });
    expect([await seats(F2), await count()]).toEqual([0, before]);
    // The refused call stored no idempotency answer; a replay of the first returns it unchanged.
    expect(await one(`select count(*)::int from public.idempotency_keys where key = 'k-2'`)).toBe(
      0,
    );
    expect(ok(await commitAs(B, book(F2, '', "'k-1'")))).toBe(true);
    expect([await seats(F2), await count()]).toEqual([0, before]);
  });

  it('a flight the caller cannot see (or that does not exist) is refused', async () => {
    const before = await count();
    for (const who of [null, A]) {
      const r = await commitAs(who, book(uid(999)));
      expect(r).toEqual({ error: 'Not found: a Flight you may not see' });
    }
    expect(
      ok(await commitAs(A, `select public.create_booking('{"email": "a@x.test"}'::jsonb)`)),
    ).toBe(false);
    expect(await count()).toBe(before);
  });

  it('every direct table path stays refused, including complete NOT NULL inserts', async () => {
    const before = [await count(), await seats(F)];
    const id = (await db.query<{ id: string }>(`select id from public.bookings limit 1`)).rows[0]!
      .id;
    for (const who of [null, A])
      for (const sql of [
        `insert into public.bookings (flight_id, email, total, status) values ('${F}', 'x@x.test', 1, 'held')`,
        `insert into public.bookings (flight_id, email, total, status, traveler_id) values ('${F}', 'x@x.test', 50000, 'paid', '${A}')`,
        `insert into public.bookings (flight_id, email) values ('${F}', 'x@x.test')`,
        `update public.bookings set total = 1 where id = '${id}'`,
        `update public.bookings set status = 'cancelled' where id = '${id}'`,
        `delete from public.bookings where id = '${id}'`,
        `update public.flights set seats_left = 1000 where id = '${F}'`,
        `select public.handle_payment_webhook('{}'::jsonb)`,
      ])
        expect(ok(await commitAs(who, sql)), `${who ?? 'guest'}: ${sql}`).toBe(false);
    expect([await count(), await seats(F)]).toEqual(before);
    // The database owner's own write cannot forge a total or change one either.
    await expect(
      db.exec(`update public.bookings set total = 1 where id = '${id}'`),
    ).rejects.toThrow(/INV-2/);
  });
});
