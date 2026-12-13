import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { SAMPLES } from '../test-fixtures';
import { workshop } from '../test-fixtures-effects';
import { GRANT_FIXTURES, withConfirmedGrants } from '../test-fixtures-grants';
import { typedSample } from '../test-fixtures-typed';
import { UNFAMILIAR } from '../test-fixtures-unfamiliar';
import { admits } from './oracle';
import { securityPlan } from './plan';

/*
 * Remediation R-C: a function called directly by a caller the rule does not name. A create makes
 * the caller's own row, so the principal decides. An update or delete acts on the holder's row,
 * so the contract decides from the caller, that row's owner and shop, and the rule's scope.
 * Every expectation is pinned here: the only change from C3-D1 is workshop's own-scoped Task
 * update (allow → deny), the case whose function was right and whose test was wrong.
 */

const ALLOW_CREATES: [string, string][] = [
  ['barber', 'P-Appointment.create.Customer.own'],
  ['travel', 'P-Booking.create.Guest.own'],
  ['travel', 'P-Booking.create.Traveler.own'],
  ['coffee', 'P-Order.create.Customer.own'],
  ['clinic', 'P-Visit.create.Patient.own'],
  ['facility', 'P-Reservation.create.Technician.own'],
  ['facility', 'P-Reservation.create.Technician.tenant'],
  ['workshop', 'P-Invoice.create.Member.own'],
];
const EXPECTED: [string, string, 'allow' | 'deny'][] = [
  ...ALLOW_CREATES.flatMap(([n, id]) =>
    [n, `${n}-typed`].map((p): [string, string, 'allow'] => [p, `${id}/direct-rpc`, 'allow']),
  ),
  ['perfume-typed', 'P-Order.create.Shopper.own/direct-rpc', 'allow'],
  // A tenant-scoped grant on the same table admits the role-less shop member: allow.
  ...['facility', 'facility-typed'].flatMap((p) =>
    ['own', 'tenant'].map((s): [string, string, 'allow'] => [
      p,
      `P-Reservation.update.Technician.${s}/direct-rpc`,
      'allow',
    ]),
  ),
  ['workshop', 'P-Task.update.Member.own/direct-rpc', 'deny'],
  ['workshop-typed', 'P-Task.update.Member.own/direct-rpc', 'deny'],
];
const GRANT_EXPECTED = [
  'barber-grants G-50be84c7',
  'barber-grants G-a31565f0',
  'perfume-grants G-3101d65c',
  'marketplace-grants G-0bcea673',
  'marketplace-grants G-fb86cf6e',
  'barber-partial G-50be84c7',
  'barber-partial G-a31565f0',
].map((x) => `${x}/direct-rpc deny`);

const packs = [...SAMPLES, ...UNFAMILIAR, workshop].flatMap((s) => [
  { name: s.name, c: compileSample(s) },
  { name: `${s.name}-typed`, c: compileSample(typedSample(s)) },
]);
const directOf = (name: string, c: (typeof packs)[number]['c']) =>
  securityPlan(c)
    .filter((k) => k.kind === 'direct-rpc')
    .map((k): [string, string, string] => [name, k.id, k.expect]);

describe('direct-rpc expectations (R-C)', () => {
  it('every sample case is pinned: only the own-scoped Task update changed', () => {
    const actual = packs.flatMap((p) => directOf(p.name, p.c));
    const key = (x: string[]) => x.join(' ');
    expect(actual.map(key).sort()).toEqual(EXPECTED.map(key).sort());
    expect(actual).toHaveLength(23);
  });

  it('every confirmed-grant fixture case is unchanged', () => {
    const actual = GRANT_FIXTURES.flatMap((fx) =>
      directOf(fx.name, withConfirmedGrants(fx, compileSample(fx.sample))),
    ).map(([n, id, e]) => `${n} ${id} ${e}`);
    expect(actual).toEqual(GRANT_EXPECTED);
  });

  for (const name of ['workshop', 'workshop-typed']) {
    const c = packs.find((p) => p.name === name)!.c;
    const plan = securityPlan(c);
    const byId = (id: string) => plan.find((k) => k.id === `P-Task.update.Member.own/${id}`)!;

    it(`${name}: the owner may rename their task, a non-owner may not`, () => {
      expect([byId('allowed').caller, byId('allowed').row, byId('allowed').expect]).toEqual([
        'holder',
        'base',
        'allow',
      ]);
      expect([byId('other-owner').expect, byId('signed-out').expect]).toEqual(['deny', 'deny']);
      const direct = byId('direct-rpc');
      expect([direct.caller, direct.row, direct.expect, direct.operation]).toEqual([
        'norole',
        'base',
        'deny',
        'renameTask',
      ]);
      // The expectation is the contract's own answer for that caller and row.
      expect(admits(c, 'Task', 'update', 'norole', 'base')).toBe(false);
      expect(admits(c, 'Task', 'update', 'holder', 'base')).toBe(true);
    });
  }
});
