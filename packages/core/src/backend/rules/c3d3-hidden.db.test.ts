import { afterEach, describe, expect, it } from 'vitest';
import { asUser, freshDb, sqlOf, testEngine, uid, type Db } from '../compile/test-db';
import { invariantPlan } from '../compile/invariants';
import { heldOf } from '../decisions/test-decide';
import type { Sample } from '../test-fixture-helpers';
import { compileSample } from '../test-compile';
import { travel } from '../test-fixtures';
import { typedSample } from '../test-fixtures-typed';

/*
 * C3-D3 §9.7 "hidden or unauthorized flights cannot be reached". travel itself makes every flight
 * public, so this focused fixture (tests only; the travel contract is unchanged) hides unpublished
 * flights, as perfume hides unpublished products: `filter published=true`. An existing flight the
 * caller may not read can never be booked, by a guest or a traveler; the refusal takes no seat and
 * copies no price. A mutant without the function's visibility check books it, so the test catches it.
 */

const sample = (): Sample => {
  const s = structuredClone(typedSample(travel));
  s.spec.entities[0]!.fields.push({ name: 'published', type: 'boolean', notes: '' });
  s.draft.queryPatterns = [
    'Flight: filter published=true, origin,destination,departDate; sort price; by searchFlights',
  ];
  return s;
};
const c = compileSample(sample());
const [A, OPEN, HIDDEN] = [uid(1), uid(100), uid(101)];
const CHECK =
  / {2}if \(payload->>'flight'\)::uuid is not null and not exists[^\n]*\n[^\n]*may not see[^\n]*\n {2}end if;\n/;
let db: Db | undefined;
afterEach(() => db?.close());

async function deployed(migration: string): Promise<Db> {
  const d = await freshDb();
  await d.exec(migration);
  await d.exec(`insert into auth.users (id) values ('${A}');
    insert into public.user_roles (user_id, role) values ('${A}', 'Traveler');
    insert into public.flights (id, origin, destination, depart_date, price, seats_left, published)
      values ('${OPEN}', 'A', 'B', '2031-05-10', 50000, 3, true),
             ('${HIDDEN}', 'A', 'C', '2031-05-11', 70000, 3, false);`);
  return d;
}

const book = (f: string) =>
  `select public.create_booking('{"flight": "${f}", "email": "a@x.test"}'::jsonb) as b`;
const ok = (r: Awaited<ReturnType<typeof asUser>>) =>
  !('error' in r) && Math.max(r.count, r.rows.length) > 0;

describe(`C3-D3 hidden flights cannot be booked (${testEngine()})`, () => {
  it('the hidden-flight variant is released like travel (both triggers ship, nothing held)', () => {
    expect(heldOf(c)).not.toContain('createBooking');
    expect(invariantPlan(c).artifacts.map((a) => a.name)).toEqual([
      'goship_capacity_bookings_flight_id',
      'goship_derived_bookings_total',
    ]);
    expect(sqlOf(c).migration).toMatch(CHECK);
  });

  it('an existing unpublished flight is refused for a guest and a traveler; a published one books', async () => {
    db = await deployed(sqlOf(c).migration);
    for (const who of [null, A]) {
      expect(await asUser(db, who, book(HIDDEN))).toEqual({
        error: 'Not found: a Flight you may not see',
      });
      expect(ok(await asUser(db, who, `select * from public.flights where id = '${HIDDEN}'`))).toBe(
        false,
      );
      expect(ok(await asUser(db, who, book(OPEN)))).toBe(true);
    }
    const seats = await db.query(`select seats_left from public.flights where id = '${HIDDEN}'`);
    expect(seats.rows).toEqual([{ seats_left: 3 }]);
  }, 60_000);

  it('mutant (visibility check removed): the hidden flight is booked, so the test catches it', async () => {
    const mutant = sqlOf(c).migration.replace(CHECK, '');
    expect(mutant).not.toContain('may not see');
    db = await deployed(mutant);
    expect(ok(await asUser(db, A, book(HIDDEN)))).toBe(true);
  }, 60_000);
});
