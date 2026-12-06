import type { DraftPermission } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { barber, marketplace } from '../test-fixtures';
import { grantsFromDraft } from './from-draft';
import { effectiveStatus } from './semantics';

/*
 * C2-A, corrections 1 and 4: draft permissions are AI-written proposals. Nothing the draft says
 * (critical or not) confirms or widens one; roles are exact names or the two fixed tokens.
 */

const b = compileSample(barber);
const m = compileSample(marketplace);
const ctx = (c: typeof b) => ({
  entities: c.entities,
  roles: c.roles,
  stateMachines: c.stateMachines,
});

const line = (p: Partial<DraftPermission>): DraftPermission => ({
  role: 'Customer',
  entity: 'Appointment',
  actions: 'read',
  scope: 'own',
  via: '',
  fields: '',
  where: '',
  reason: 'r',
  critical: false,
  ...p,
});

const from = (c: typeof b, ...ps: Partial<DraftPermission>[]) =>
  grantsFromDraft(ctx(c), ps.map(line));

describe('draft permissions → grant proposals', () => {
  it('gives one proposal per action, never confirmed, critical or not', () => {
    for (const critical of [true, false]) {
      const { grants, issues } = from(b, { actions: 'read,create', critical });
      expect(issues).toEqual([]);
      expect(grants.map((g) => g.action)).toEqual(['read', 'create']);
      for (const g of grants) {
        expect(g).toMatchObject({
          status: 'proposed',
          confirmation: null,
          markedCritical: critical,
        });
        expect(effectiveStatus(g)).toBe('proposed');
        expect(g.source).toEqual({ kind: 'draft', ref: 'permissions[0]' });
        expect(g.scope).toEqual({
          kind: 'own',
          path: [{ entity: 'Appointment', field: 'customerId' }],
        });
      }
    }
  });

  it('gives the same meaning the same id, whatever the draft calls critical', () => {
    const [x] = from(b, { critical: true }).grants;
    const [y] = from(b, { critical: false }).grants;
    expect(x!.id).toBe(y!.id);
  });

  it('maps only the fixed tokens and exact role names', () => {
    const p = (role: string) => from(b, { role, scope: 'all', entity: 'Barber' }).grants[0]!;
    expect(p('anyone').principal).toEqual({ kind: 'anonymous' });
    expect(p('signed-in').principal).toEqual({ kind: 'signed-in' });
    expect(p('Barber').principal).toEqual({ kind: 'role', role: 'Barber' });
    for (const near of ['barber', 'Barbers', 'admin', 'staff', 'everyone', 'authenticated']) {
      const g = p(near);
      expect(g.status).toBe('unresolved');
      expect(g.principal).toEqual({ kind: 'role', role: near });
    }
  });

  it('follows `via` link by link to the tenant', () => {
    const [g] = from(m, {
      role: 'Seller',
      entity: 'Offer',
      scope: 'member',
      via: 'listing.storeId',
    }).grants;
    expect(g!.scope).toEqual({
      kind: 'member',
      path: [
        { entity: 'Offer', field: 'listing' },
        { entity: 'Listing', field: 'storeId' },
      ],
      tenant: 'Store',
    });
    expect(g!.status).toBe('proposed');
  });

  it('leaves a part that does not resolve unresolved, with the reason', () => {
    const cases: Partial<DraftPermission>[] = [
      { scope: 'own', via: 'nosuch' },
      { scope: 'member', via: 'barber.nosuch' },
      { fields: 'startsAt, secretNotes' },
      { where: 'status = refunded' },
      { where: 'startsAt > now()' },
    ];
    for (const c of cases) {
      const [g] = from(b, c).grants;
      expect(g!.status).toBe('unresolved');
      expect(g!.unresolvedReasons.length).toBeGreaterThan(0);
    }
  });

  it('types a state condition on the machine field', () => {
    const [g] = from(b, { where: 'status = pending|confirmed' }).grants;
    expect(g!.where).toEqual([
      {
        kind: 'state',
        field: { entity: 'Appointment', field: 'status' },
        in: ['pending', 'confirmed'],
      },
    ]);
  });

  it('reports a line for an unknown table or action and grants nothing for it', () => {
    const { grants, issues } = from(b, { entity: 'Invoices' }, { actions: 'read,approve' });
    expect(grants.map((g) => g.action)).toEqual(['read']);
    expect(issues).toHaveLength(2);
    expect(issues.join(' ')).toMatch(/Invoices is not a table/);
    expect(issues.join(' ')).toMatch(/unknown action approve/);
  });

  it('keeps one proposal per meaning', () => {
    expect(from(b, {}, { reason: 'again', critical: true }).grants).toHaveLength(1);
  });
});
