import { describe, expect, it } from 'vitest';
import { compileSample } from '../../test-compile';
import { travel } from '../../test-fixtures';
import { perfume } from '../../test-fixtures-commerce';
import { workshop } from '../../test-fixtures-effects';
import { typedSample } from '../../test-fixtures-typed';
import { heldOperations } from '../../validate';
import { SUPABASE_IDENTITY } from '../identity';
import { invariantPlan, invariantsSql } from '.';
import { asUser, race, twoConnections, USER_A, USER_B, type Conn } from './test-race';

/*
 * T-CONC-1 (C3-C1, plan §10.5): capacity under two real connections on Postgres 16. Supersedes
 * the C3-B seat design review: a `check` let a read-then-write take the last seat twice; the
 * capacity trigger takes it atomically, and the read-then-write mutant below proves the test
 * would catch a regression. CI runs these (TEST_DATABASE_URL); PGlite never stands in.
 */

const url = process.env.TEST_DATABASE_URL;
const ws = compileSample(typedSample(workshop));
const pf = compileSample(typedSample(perfume));
const tr = compileSample(typedSample(travel));
const n = async (x: Conn, sql: string) => Number(Object.values((await x.unsafe(sql))[0]!)[0]);

/** The C3-B gap, as a mutant: the trigger reads the counter, then writes it. */
const readThenWrite = `create or replace function public."goship_capacity_seat_takings_seat_id"()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v integer;
begin
  if tg_op = 'INSERT' then
    select "left" into v from public."seats" where id = new."seat_id";
    if v < 1 then raise exception 'goship:INV-2: not enough left' using errcode = '23514'; end if;
    update public."seats" set "left" = v - 1 where id = new."seat_id";
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;`;

const take = (seat: string) => (x: Conn, who: 'a' | 'b') =>
  x.unsafe(`insert into public.seat_takings (seat_id, member_id) values ($1, $2)`, [
    seat,
    who === 'a' ? USER_A : USER_B,
  ]);

describe('T-CONC-1 capacity under two connections (C3-C1)', () => {
  it('compiles: workshop seat capacity ships, takeSeat stays held; travel stays withheld', () => {
    expect(invariantPlan(ws).artifacts.map((a) => a.kind)).toContain('capacity');
    expect(heldOperations(ws).has('takeSeat')).toBe(true);
    expect(invariantPlan(tr).artifacts.filter((a) => a.kind === 'capacity')).toEqual([]);
    expect(invariantPlan(tr).withheld.map((w) => w.name)).toContain(
      'goship_capacity_bookings_flight_id',
    );
  });

  it.skipIf(!url)(
    'workshop: two members race for the last seat; exactly one takes it',
    async () => {
      await twoConnections(ws, async (a, b, ids) => {
        const seat = ids.get('Seat')!;
        await a.unsafe(`update public.seats set "left" = 1 where id = $1`, [seat]);
        const before = await n(a, `select count(*) from public.seat_takings`);
        expect(await race(a, b, take(seat))).toEqual(['ok', '23514']);
        expect(await n(a, `select "left" from public.seats where id = '${seat}'`)).toBe(0);
        expect(await n(a, `select count(*) from public.seat_takings`)).toBe(before + 1);
      });
    },
    120_000,
  );

  it.skipIf(!url)(
    'mutant (read-then-write): both members take the last seat',
    async () => {
      await twoConnections(ws, async (a, b, ids) => {
        const seat = ids.get('Seat')!;
        await a.unsafe(readThenWrite);
        await a.unsafe(`update public.seats set "left" = 1 where id = $1`, [seat]);
        expect(await race(a, b, take(seat))).toEqual(['ok', 'ok']);
      });
    },
    120_000,
  );

  const order = (items: { perfume: string; quantity: number }[]) => (x: Conn) =>
    asUser(x, USER_B, `select public.place_order($1::text::jsonb)`, [
      JSON.stringify({ address: { city: 'C', street: 'S' }, items }),
    ]);

  it.skipIf(!url)(
    'perfume: two orders race for the same stock; one is refused',
    async () => {
      await twoConnections(pf, async (a, b, ids) => {
        const p = ids.get('Perfume')!;
        await a.unsafe(`update public.perfumes set stock = 3, published = true where id = $1`, [p]);
        expect(await race(a, b, order([{ perfume: p, quantity: 2 }]))).toEqual(['ok', '23514']);
        expect(await n(a, `select stock from public.perfumes where id = '${p}'`)).toBe(1);
      });
    },
    120_000,
  );

  it.skipIf(!url)(
    'perfume: crossed multi-line orders never deadlock; a failed line takes nothing',
    async () => {
      await twoConnections(pf, async (a, b, ids) => {
        const p1 = ids.get('Perfume')!;
        const p2 = '00000000-0000-4000-8fff-000000000002';
        await a.unsafe(`update public.perfumes set stock = 5, published = true where id = $1`, [
          p1,
        ]);
        await a.unsafe(
          `insert into public.perfumes (id, name, price, stock, published) select $1, name, price, 5, true from public.perfumes where id = $2`,
          [p2, p1],
        );
        const crossed = (x: Conn, who: 'a' | 'b') =>
          order(
            who === 'a'
              ? [
                  { perfume: p1, quantity: 1 },
                  { perfume: p2, quantity: 1 },
                ]
              : [
                  { perfume: p2, quantity: 1 },
                  { perfume: p1, quantity: 1 },
                ],
          )(x);
        expect(await race(a, b, crossed)).toEqual(['ok', 'ok']);
        const stock = `select sum(stock) from public.perfumes where id in ('${p1}', '${p2}')`;
        expect(await n(a, stock)).toBe(6);
        await a.unsafe('begin');
        const failed = order([
          { perfume: p1, quantity: 1 },
          { perfume: p2, quantity: 99 },
        ])(a).then(
          () => 'ok',
          (e: { code?: string }) => e.code,
        );
        expect(await failed).toBe('23514');
        await a.unsafe('rollback');
        expect(await n(a, stock)).toBe(6);
      });
    },
    120_000,
  );

  it.skipIf(!url)(
    'travel (test-only compile, never shipped): the last flight seat is taken once',
    async () => {
      const all = invariantsSql(tr, SUPABASE_IDENTITY, { all: true }).join('\n');
      await twoConnections(
        tr,
        async (a, b, ids) => {
          const flight = ids.get('Flight')!;
          await a.unsafe(`update public.flights set seats_left = 1 where id = $1`, [flight]);
          const book = (x: Conn) =>
            x.unsafe(
              `insert into public.bookings select (jsonb_populate_record(null::public.bookings, to_jsonb(b) || jsonb_build_object('id', gen_random_uuid()))).* from public.bookings b where b.id = $1`,
              [ids.get('Booking')!],
            );
          expect(await race(a, b, book)).toEqual(['ok', '23514']);
          expect(await n(a, `select seats_left from public.flights where id = '${flight}'`)).toBe(
            0,
          );
        },
        all,
      );
    },
    120_000,
  );
});
