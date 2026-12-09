import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { barber, travel } from '../test-fixtures';
import { workshop } from '../test-fixtures-effects';
import { facility, grove, workflow } from '../test-fixtures-workflows';
import { review } from '../test-fixtures-unfamiliar';
import { check, exclusion, immutable, reference, unique } from './db-kinds';
import { implementation } from './link-kinds';
import type { Got } from './refs';
import { capacity, derived, precondition, transition } from './server-kinds';

// C3-A: each kind's spec resolves against the real contract or is refused with a reason (never fuzzy).

const reason = <T>(g: Got<T>) => ('miss' in g ? g.miss : '');
const spec = <T>(g: Got<T>) => {
  if ('miss' in g) throw new Error(g.miss);
  return g.ok;
};

describe('database kinds', () => {
  const g = compileSample(grove);
  const w = compileSample(workflow);
  const b = compileSample(barber);

  it('types a partial unique key on real fields and states', () => {
    expect(spec(unique(g, 'Pledge(sapling) where status in active'))).toEqual({
      kind: 'unique',
      entity: 'Pledge',
      fields: [{ entity: 'Pledge', field: 'sapling' }],
      where: { field: { entity: 'Pledge', field: 'status' }, in: ['active'] },
    });
    expect(reason(unique(g, 'Pledge(sapling) where status in paused'))).toMatch(/no state paused/);
    expect(reason(unique(g, 'Pledge(tree)'))).toMatch(/no field "tree" on Pledge/);
    expect(reason(unique(g, 'Pledges()'))).toMatch(/names no fields/);
  });

  it('types the four check tests', () => {
    expect(spec(check(g, 'Sapling.species max 80')).test).toEqual({ op: 'length', max: 80 });
    expect(spec(check(compileSample(review), 'Review.score 1..5')).test).toEqual({
      op: 'range',
      min: 1,
      max: 5,
    });
    expect(spec(check(compileSample(workshop), 'Seat.left 0..')).test).toEqual({
      op: 'range',
      min: 0,
      max: null,
    });
    expect(spec(check(b, 'Appointment.startsAt < endsAt')).test).toMatchObject({
      op: 'compare',
      comparator: '<',
    });
    expect(reason(check(b, 'Appointment.startsAt soon'))).toMatch(/is not/);
  });

  it('types a no-overlap rule only on a resource and two times', () => {
    expect(
      spec(exclusion(b, 'Appointment(barber,startsAt,endsAt) where status in pending,confirmed'))
        .activeWhere,
    ).toEqual({
      field: { entity: 'Appointment', field: 'status' },
      in: ['pending', 'confirmed'],
    });
    expect(reason(exclusion(b, 'Appointment(barber,startsAt)'))).toMatch(/exactly a resource/);
    expect(reason(exclusion(b, 'Appointment(barber,customerId,startsAt)'))).toMatch(
      /dates or times/,
    );
  });

  it('types a link and a frozen row only on what exists', () => {
    expect(spec(reference(g, 'Pledge.sapling -> Sapling'))).toEqual({
      kind: 'reference',
      from: { entity: 'Pledge', field: 'sapling' },
      to: 'Sapling',
    });
    expect(reason(reference(g, 'Pledge.sapling -> Grove'))).toMatch(/not a link to Grove/);
    expect(spec(immutable(w, 'DocumentVersion'))).toEqual({
      kind: 'immutable',
      entity: 'DocumentVersion',
      fields: [],
      after: null,
    });
    expect(reason(immutable(w, 'DocumentVersion where status in final'))).toMatch(/is not/);
  });
});

describe('server kinds', () => {
  const t = compileSample(travel);
  const r = compileSample(review);
  const ws = compileSample(workshop);

  it('types a transition from the state machine, with its roles and operation', () => {
    expect(spec(transition(ws, 'Task.status review>done')).moves).toEqual([
      { from: 'review', to: 'done', roles: ['Member'], operation: 'completeTask' },
    ]);
    expect(reason(transition(ws, 'Task.status todo>done'))).toMatch(/no move todo>done/);
    expect(reason(transition(ws, 'Project.name'))).toMatch(/no state machine/);
  });

  it('types capacity only with a stated model and a whole-number limit on the parent', () => {
    const c = spec(
      capacity(
        t,
        'Booking per flight limit Flight.seatsLeft remaining active status in held,paid via createBooking',
      ),
    );
    expect(c.limit).toEqual({
      model: 'remaining',
      source: { from: 'field', field: { entity: 'Flight', field: 'seatsLeft' } },
    });
    expect(c.quantity).toEqual({ from: 'const', value: 1 });
    expect(
      reason(capacity(t, 'Booking per flight limit Flight.seatsLeft via createBooking')),
    ).toMatch(/is not/);
    expect(reason(capacity(t, 'Booking per flight limit 10 remaining via createBooking'))).toMatch(
      /constant limit/,
    );
    expect(
      reason(capacity(t, 'Booking per flight limit Flight.price total via createBooking')),
    ).toMatch(/whole number/);
    expect(
      reason(capacity(t, 'Booking per flight limit Flight.seatsLeft total via searchFlights')),
    ).toMatch(/does not write Booking/);
  });

  it('refuses a remaining counter that a move would leave short (cancellation gives seats back)', () => {
    const fac = compileSample(facility);
    const line = (release: string) =>
      `Reservation per equipment limit 3 total active status in booked${release} via reserveEquipment`;
    expect(spec(capacity(fac, line(''))).releasedBy).toEqual([]);
    expect(spec(capacity(fac, line(' release booked>cancelled'))).releasedBy).toEqual([
      { from: 'booked', to: 'cancelled' },
    ]);
    expect(reason(capacity(fac, line(' release cancelled>booked')))).toMatch(
      /does not leave the active states/,
    );
  });

  it('types the three precondition forms, a move-scoped gate included', () => {
    const gate = spec(
      precondition(
        r,
        'decideManuscript in_review>accepted: count Review.manuscript where verdict in accept >= 2',
      ),
    );
    expect(gate.move).toEqual({ from: 'in_review', to: 'accepted' });
    expect(gate.test).toMatchObject({ form: 'count', child: 'Review', comparator: '>=', n: 2 });
    expect(spec(precondition(r, 'submitReview: actor is-not manuscript.authorId')).test).toEqual({
      form: 'actor',
      path: [
        { entity: 'Review', field: 'manuscript' },
        { entity: 'Manuscript', field: 'authorId' },
      ],
      test: 'is-not',
    });
    expect(
      reason(precondition(r, 'decideManuscript submitted>accepted: count Review.manuscript >= 2')),
    ).toMatch(/makes no move/);
    expect(reason(precondition(r, 'submitReview: actor is manuscript.title'))).toMatch(
      /does not hold a user/,
    );
    expect(reason(precondition(r, 'listMyManuscripts: count Review.manuscript >= 1'))).toMatch(
      /is a query/,
    );
    expect(
      reason(
        precondition(compileSample(facility), 'reserveEquipment: equipment.status not in failed'),
      ),
    ).toMatch(/no field "status" on Equipment/);
  });

  it('types derived values as a snapshot or a total, numbers only', () => {
    expect(spec(derived(t, 'Booking.total = flight.price')).from).toEqual({
      as: 'snapshot',
      path: [{ entity: 'Booking', field: 'flight' }],
      field: { entity: 'Flight', field: 'price' },
    });
    expect(reason(derived(t, 'Booking.email = flight.origin'))).toMatch(/not a number/);
    expect(reason(derived(t, 'Booking.total = price'))).toMatch(/no field "price" on Booking/);
    expect(reason(derived(t, 'Booking.total = total'))).toMatch(/does not reach a linked row/);
  });

  it('types implementation contracts on a real operation or none', () => {
    expect(spec(implementation(t, 'service', 'searchFlights: results match'))).toEqual({
      kind: 'service',
      operation: 'searchFlights',
      outcome: 'results match',
    });
    expect(spec(implementation(t, 'job', '-: nightly'))).toEqual({
      kind: 'job',
      operation: null,
      outcome: 'nightly',
    });
    expect(reason(implementation(t, 'external', 'sendSms: sent'))).toMatch(
      /no operation "sendSms"/,
    );
  });
});
