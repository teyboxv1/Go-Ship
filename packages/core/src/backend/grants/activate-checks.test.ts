import type { BackendContractContent, Policy } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileRpcs } from '../compile';
import { compileSample } from '../test-compile';
import {
  barberGrants,
  marketplaceGrants,
  perfumeGrants,
  withConfirmedGrants,
} from '../test-fixtures-grants';
import { perfume } from '../test-fixtures';
import { activateGrants } from './activate';
import { confirmed, grant } from './test-grants';
import { directWriteConflicts, readConflicts, writeConflicts } from './activate-fields';

/*
 * C2-C defences each test reaches on its own (targeted mutations K7, K10, K11, K12): a stale
 * confirmation, a status move next to an "every signed-in user" grant, and the field rules that
 * keep role-dependent columns from widening on Supabase.
 */

type C = BackendContractContent;
const enforced = (c: C) =>
  c.validation.filter((f) => f.code === 'grant-enforced').map((f) => f.subject);

describe('activation trusts only grants confirmed for their current context', () => {
  it('a confirmation left on a grant whose context changed activates nothing', () => {
    const base = compileSample(barberGrants.sample);
    const confirmed = withConfirmedGrants(barberGrants, base).grants;
    expect(enforced(activateGrants({ ...base, grants: confirmed }))).toContain(
      'confirmAppointment',
    );
    const stale = confirmed.map((g) =>
      g.confirmation ? { ...g, confirmation: { ...g.confirmation, context: 'stale' } } : g,
    );
    expect(enforced(activateGrants({ ...base, grants: stale }))).toEqual([]);
  });

  it('a stale wider grant on the same need holds the operation (fails closed)', () => {
    const base = compileSample(barberGrants.sample);
    const confirmedGrants = withConfirmedGrants(barberGrants, base).grants;
    const book = confirmedGrants.find(
      (g) => g.entity === 'Appointment' && g.action === 'create' && g.confirmation,
    )!;
    // Everyone signed in may book: confirmed once, but for another context (stale).
    const wider = confirmed(base, grant({ ...book, principal: { kind: 'signed-in' } }), 'someone');
    const stale = { ...wider, confirmation: { ...wider.confirmation!, context: 'stale' } };
    const c = activateGrants({ ...base, grants: [...confirmedGrants, stale] });
    expect(enforced(c)).not.toContain('createAppointment');
    expect(c.policies.some((p) => p.entity === 'Appointment' && p.role === '@signed-in')).toBe(
      false,
    );
  });
});

describe('status moves', () => {
  it('an "every signed-in user" update grant never opens a status move', () => {
    const c = withConfirmedGrants(barberGrants, compileSample(barberGrants.sample));
    const everyone: Policy = {
      entity: 'Appointment',
      action: 'update',
      role: '@signed-in',
      condition: 'all',
      where: [],
      grant: 'g-everyone',
    };
    const sql = (x: C) => compileRpcs(x).find((r) => r.operation === 'confirmAppointment')!.sql;
    expect(sql({ ...c, policies: [...c.policies, everyone] })).toBe(sql(c));
  });
});

describe('field rules', () => {
  it('a table whose read policies return different columns is a conflict', () => {
    const p = compileSample(perfume);
    const c0 = p.policies.filter((x) => x.entity === 'Customer' && x.action === 'read');
    expect(c0.length).toBeGreaterThan(0);
    const narrowed: Policy = { ...c0[0]!, grant: 'g-profile', fields: ['id', 'full_name'] };
    expect(readConflicts(p, [...p.policies, narrowed]).has('Customer')).toBe(true);
    const only = p.policies.filter((x) => !c0.includes(x));
    expect(readConflicts(p, [...only, narrowed]).has('Customer')).toBe(false);
  });

  it('a direct write whose table accepts more than a grant allows is a conflict', () => {
    const c = withConfirmedGrants(marketplaceGrants, compileSample(marketplaceGrants.sample));
    const ops = c.operations.filter(
      (o) => o.transport === 'table' && o.effect === 'create' && o.target.entity === 'Offer',
    );
    expect(ops.length).toBeGreaterThan(0);
    const offerCreate = () => [{ entity: 'Offer', action: 'create' as const }];
    expect([...directWriteConflicts(c, c.policies, ops, offerCreate)]).toEqual([]);
    const grant = c.policies.find((x) => x.entity === 'Offer' && x.action === 'create' && x.grant)!;
    // A C0 policy (no grant, no fields) on the same writes, for another role.
    const wider: Policy = { ...grant, role: 'Seller' };
    delete wider.grant;
    delete wider.fields;
    const conflicts = directWriteConflicts(c, [...c.policies, wider], ops, offerCreate);
    expect(conflicts.has(ops[0]!.id)).toBe(true);
  });

  it('an operation served by a function is checked too: pooled column grants never widen', () => {
    const c = withConfirmedGrants(perfumeGrants, compileSample(perfumeGrants.sample));
    expect([...writeConflicts(c, c.policies)]).toEqual([]);
    const address = c.policies.find((x) => x.entity === 'Address' && x.grant)!;
    // A second role granted only the city: the column grant (pooled) would let it write the street.
    const cityOnly: Policy = { ...address, role: 'Courier', grant: 'g-city', fields: ['city'] };
    expect([...writeConflicts(c, [...c.policies, cityOnly])]).toEqual(['Address:create']);
    const placeOrder = c.operations.filter((o) => o.id === 'placeOrder');
    expect(placeOrder[0]!.transport).toBe('rpc');
    const held = directWriteConflicts(c, [...c.policies, cityOnly], placeOrder, () => [
      { entity: 'Address', action: 'create' },
    ]);
    expect([...held]).toEqual(['placeOrder']);
  });
});
