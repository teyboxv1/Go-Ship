import postgres from 'postgres';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../../test-compile';
import { workshop } from '../../test-fixtures-effects';
import { typedSample } from '../../test-fixtures-typed';
import { heldOperations } from '../../validate';
import { fixtureRows } from '../pgtap';
import { sqlOf } from '../test-db';
import { POSTGRES_TEST_SHIM } from '../test-shims';

/*
 * C3-B design review, workshop INV-2 "last seat once" (typed `check Seat.left 0..`). Two real
 * connections on Postgres 16 (CI only: PGlite has one connection and never stands in, plan §10.5).
 *
 * The check proves less than the rule says. With an in-place decrement (`left = left - 1`) the
 * row lock serialises the two takes and the check refuses the second. With a read-then-write
 * (both read 1, both write 0) both takes succeed and the check never fires: two members hold the
 * last seat. "Once" needs the seat consumed atomically under the parent lock — a `capacity`
 * (remaining) rule on takeSeat, which is C3-C. So takeSeat stays held.
 */

const url = process.env.TEST_DATABASE_URL;
const c = compileSample(typedSample(workshop));

describe('workshop INV-2 "last seat once" (design review)', () => {
  it('the check compiles, and takeSeat stays held (no C3-B release)', () => {
    expect(c.invariants.find((v) => v.id === 'INV-2')?.spec?.kind).toBe('check');
    expect(heldOperations(c).has('takeSeat')).toBe(true);
  });

  it.skipIf(!url)(
    'two connections: in-place decrement is refused once; read-then-write takes the last seat twice',
    async () => {
      const admin = postgres(url!, { max: 1, onnotice: () => undefined });
      const name = `goship_seat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      await admin.unsafe(`create database ${name}`);
      const target = new URL(url!);
      target.pathname = `/${name}`;
      const a = postgres(target.toString(), { max: 1, onnotice: () => undefined });
      const b = postgres(target.toString(), { max: 1, onnotice: () => undefined });
      try {
        await a.unsafe('create extension if not exists btree_gist');
        await a.unsafe(POSTGRES_TEST_SHIM).simple();
        await a.unsafe(sqlOf(c).migration).simple();
        await a.unsafe(fixtureRows(c).setup.join('\n')).simple();
        const seat = fixtureRows(c).ids.get('Seat')!;
        const where = `where id = '${seat}'`;
        const left = async () =>
          Number((await a.unsafe(`select "left" from public.seats ${where}`))[0]!.left);

        // 1. In-place decrement: B waits for A's row lock, re-reads 0 and the check refuses -1.
        await a.unsafe(`update public.seats set "left" = 1 ${where}`);
        await a.unsafe('begin');
        await b.unsafe('begin');
        await a.unsafe(`update public.seats set "left" = "left" - 1 ${where}`);
        const second = b.unsafe(`update public.seats set "left" = "left" - 1 ${where}`).then(
          () => 'took',
          (e: { code?: string }) => e.code,
        );
        await a.unsafe('commit');
        expect(await second).toBe('23514');
        await b.unsafe('rollback');
        expect(await left()).toBe(0);

        // 2. Read-then-write: both read 1 before either writes; both write 0; both succeed.
        await a.unsafe(`update public.seats set "left" = 1 ${where}`);
        await a.unsafe('begin');
        await b.unsafe('begin');
        const ra = Number((await a.unsafe(`select "left" from public.seats ${where}`))[0]!.left);
        const rb = Number((await b.unsafe(`select "left" from public.seats ${where}`))[0]!.left);
        await a.unsafe(`update public.seats set "left" = ${ra - 1} ${where}`);
        await a.unsafe('commit');
        await b.unsafe(`update public.seats set "left" = ${rb - 1} ${where}`);
        await b.unsafe('commit');
        expect([ra, rb]).toEqual([1, 1]);
        expect(await left()).toBe(0); // two takes recorded, the check satisfied: the gap C3-C closes
      } finally {
        await a.end();
        await b.end();
        await admin.unsafe(`drop database if exists ${name} with (force)`);
        await admin.end();
      }
    },
    120_000,
  );
});
