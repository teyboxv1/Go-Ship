import { describe, expect, it } from 'vitest';
import { compileSample } from '../../test-compile';
import { travel } from '../../test-fixtures';
import { typedSample } from '../../test-fixtures-typed';
import { asUser, outcome, race, twoConnections, USER_B, type Conn } from './test-race';

/*
 * C3-D3 (plan §2.4, §9.7): travel createBooking on Postgres 16, through two real connections and
 * the generated `create_booking` function (the path the app calls). The last seat is taken once,
 * a refused call takes nothing, a forged total is never stored, and the read-then-write mutant
 * proves the race test would catch a regression. CI and `pnpm ci:local` run these
 * (TEST_DATABASE_URL); PGlite never stands in.
 */

const url = process.env.TEST_DATABASE_URL;
const tr = compileSample(typedSample(travel));
const n = async (x: Conn, sql: string) => Number(Object.values((await x.unsafe(sql))[0]!)[0]);

describe('C3-D3 travel createBooking under two connections', () => {
  /** The C3-B gap on travel, as a mutant: the trigger reads seats_left, then writes it. */
  const travelReadThenWrite = `create or replace function public."goship_capacity_bookings_flight_id"()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v integer;
begin
  if tg_op = 'INSERT' and new."status" in ('held', 'paid') then
    select "seats_left" into v from public."flights" where id = new."flight_id";
    if v < 1 then raise exception 'goship:INV-1: not enough left' using errcode = '23514'; end if;
    update public."flights" set "seats_left" = v - 1 where id = new."flight_id";
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;`;

  /** createBooking as the generated function runs it: B signed in, A a guest (anon). */
  const bookFn = (flight: string) => (x: Conn, who: 'a' | 'b') => {
    const call = `select public.create_booking($1::text::jsonb)`;
    const body = [JSON.stringify({ flight, email: `${who}@x.test`, total: 1 })];
    if (who === 'b') return asUser(x, USER_B, call, body);
    // `set local`: the role ends with the transaction, refused or not.
    return x.unsafe('set local role anon').then(() => x.unsafe(call, body));
  };
  /** A trusted-path insert (the database owner, as the runtime is): the triggers alone decide. */
  const bookRow = (booking: string) => (x: Conn) =>
    x.unsafe(
      `insert into public.bookings select (jsonb_populate_record(null::public.bookings, to_jsonb(b) || jsonb_build_object('id', gen_random_uuid(), 'total', 1))).* from public.bookings b where b.id = $1`,
      [booking],
    );
  const seats = (x: Conn, f: string) =>
    n(x, `select seats_left from public.flights where id = '${f}'`);

  it.skipIf(!url)(
    'travel (shipped pack, C3-D3): two createBooking calls race for the last seat; one wins',
    async () => {
      await twoConnections(tr, async (a, b, ids) => {
        const f = ids.get('Flight')!;
        await a.unsafe(`update public.flights set seats_left = 1, price = 50000 where id = $1`, [
          f,
        ]);
        const before = await n(a, `select count(*) from public.bookings`);
        expect(await race(a, b, bookFn(f))).toEqual(['ok', '23514']);
        expect(await seats(a, f)).toBe(0);
        // Exactly one new booking; its total is the flight's price, never the forged 1.
        expect(await n(a, `select count(*) from public.bookings`)).toBe(before + 1);
        expect(
          await n(
            a,
            `select count(*) from public.bookings where flight_id = '${f}' and total = 50000 and email = 'a@x.test'`,
          ),
        ).toBe(1);
        // The refused call took nothing and left no row; a later call is refused too.
        expect(await n(a, `select count(*) from public.bookings where email = 'b@x.test'`)).toBe(0);
        await b.unsafe('begin');
        expect(await outcome(bookFn(f)(b, 'b'))).toBe('23514');
        await b.unsafe('rollback');
        expect(await seats(a, f)).toBe(0);
      });
    },
    120_000,
  );

  it.skipIf(!url)(
    'travel: the counter changes between two calls (capacity raised, then exhausted)',
    async () => {
      await twoConnections(tr, async (a, b, ids) => {
        const f = ids.get('Flight')!;
        await a.unsafe(`update public.flights set seats_left = 0 where id = $1`, [f]);
        await b.unsafe('begin');
        expect(await outcome(bookFn(f)(b, 'b'))).toBe('23514');
        await b.unsafe('rollback');
        await a.unsafe(`update public.flights set seats_left = 2 where id = $1`, [f]);
        expect(await race(a, b, bookFn(f))).toEqual(['ok', 'ok']);
        expect(await seats(a, f)).toBe(0);
        expect(await race(a, b, bookFn(f))).toEqual(['23514', '23514']);
      });
    },
    120_000,
  );

  it.skipIf(!url)(
    'travel trigger alone: two trusted inserts race for the last seat; one is refused',
    async () => {
      await twoConnections(tr, async (a, b, ids) => {
        const f = ids.get('Flight')!;
        await a.unsafe(`update public.flights set seats_left = 1, price = 50000 where id = $1`, [
          f,
        ]);
        expect(await race(a, b, bookRow(ids.get('Booking')!))).toEqual(['ok', '23514']);
        expect(await seats(a, f)).toBe(0);
        // The trusted path's forged total 1 is overwritten with the flight's price.
        expect(await n(a, `select count(*) from public.bookings where total = 1`)).toBe(0);
      });
    },
    120_000,
  );

  it.skipIf(!url)(
    'mutant (read-then-write trigger): both trusted inserts take the last seat',
    async () => {
      await twoConnections(tr, async (a, b, ids) => {
        const f = ids.get('Flight')!;
        await a.unsafe(travelReadThenWrite);
        await a.unsafe(`update public.flights set seats_left = 1 where id = $1`, [f]);
        expect(await race(a, b, bookRow(ids.get('Booking')!))).toEqual(['ok', 'ok']);
      });
    },
    120_000,
  );

  it.skipIf(!url)(
    'mutant (capacity trigger dropped): createBooking overbooks, so the function relies on it',
    async () => {
      await twoConnections(tr, async (a, b, ids) => {
        const f = ids.get('Flight')!;
        await a.unsafe(`drop trigger goship_capacity_bookings_flight_id_take on public.bookings`);
        await a.unsafe(`update public.flights set seats_left = 1 where id = $1`, [f]);
        const before = await n(a, `select count(*) from public.bookings`);
        expect(await race(a, b, bookFn(f))).toEqual(['ok', 'ok']);
        expect(await n(a, `select count(*) from public.bookings`)).toBe(before + 2);
      });
    },
    120_000,
  );
});
