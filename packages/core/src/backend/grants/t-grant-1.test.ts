import type { BackendContractContent, OperationPreview } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { barber, perfume as storedPerfume } from '../test-fixtures';
import { typedSample } from '../test-fixtures-typed';
import { review } from '../test-fixtures-unfamiliar';
import { heldOperations } from '../validate';
import { grantReport } from './report';
import { confirmed, confirming, grant, idsOf } from './test-grants';

// C3-C1: the stock rule is typed, so placeOrder is live (an untyped draft holds it).
const perfume = typedSample(storedPerfume);

/*
 * T-GRANT-1 (fix plan C2, checkpoint B preview): an operation is executable under grants only
 * when every grant it needs is confirmed AND enforceable. Missing, proposed, unresolved or
 * unenforceable coverage holds it; other operations are unaffected. C0/C1 holds stay
 * authoritative: the report changes nothing in the contract.
 */

const op = (c: BackendContractContent, id: string): OperationPreview =>
  grantReport(c).operations.find((o) => o.operation === id)!;

describe('T-GRANT-1: operations need confirmed, enforceable grants', () => {
  const b = compileSample(barber);

  it('holds every operation while grants are only proposed, and changes no hold of today', () => {
    const before = structuredClone(b);
    const r = grantReport(b);
    expect(r.operations.every((o) => o.underGrants === 'held')).toBe(true);
    expect(
      r.operations.find((o) => o.operation === 'createAppointment')!.requirements[0]!.coverage,
    ).toBe('proposed');
    expect(r.findings.some((f) => f.check === 'op-grant' && f.status === 'judgment')).toBe(true);
    expect(b).toEqual(before);
    expect([...heldOperations(b)]).toEqual(['confirmAppointment']);
  });

  it('makes an operation executable once its grants are confirmed; others stay as they were', () => {
    const ids = idsOf(b, (g) => g.entity === 'Appointment' && g.action === 'create');
    const c = confirming(b, ids);
    expect(op(c, 'createAppointment').underGrants).toBe('executable');
    expect(op(c, 'listBarbers').underGrants).toBe('held');
    expect(op(c, 'confirmAppointment').underGrants).toBe('held');
  });

  it('reports a missing grant as failed, with the grant that lacks fields', () => {
    const c = {
      ...b,
      grants: b.grants.filter((g) => !(g.entity === 'Appointment' && g.action === 'create')),
    };
    const p = op(c, 'createAppointment');
    expect(p.requirements[0]!.coverage).toBe('missing');
    expect(p.reasons.join(' ')).toMatch(/no grant allows it/);
    const narrow = grant({
      principal: { kind: 'role', role: 'Customer' },
      entity: 'Appointment',
      action: 'create',
      scope: b.grants.find((g) => g.entity === 'Appointment')!.scope,
      fields: { kind: 'list', fields: [{ entity: 'Appointment', field: 'barber' }] },
    });
    const q = op({ ...c, grants: [...c.grants, confirmed(c, narrow)] }, 'createAppointment');
    expect(q.requirements[0]!.coverage).toBe('missing');
    expect(q.reasons.join(' ')).toMatch(new RegExp(`${narrow.id} does not allow startsAt, endsAt`));
  });

  it('never lets a signed-in grant serve a signed-out visitor', () => {
    const anyone = b.grants.filter(
      (g) => g.entity === 'Barber' && g.principal.kind === 'anonymous',
    );
    expect(anyone.length).toBeGreaterThan(0);
    const signedIn = anyone.map((g) =>
      confirmed(b, grant({ ...g, principal: { kind: 'signed-in' } })),
    );
    const c = { ...b, grants: [...b.grants.filter((g) => !anyone.includes(g)), ...signedIn] };
    const reqs = op(c, 'listBarbers').requirements;
    expect(reqs.find((r) => r.caller.kind === 'anonymous')!.coverage).toBe('missing');
    expect(reqs.find((r) => r.caller.kind === 'role')!.coverage).toBe('confirmed-enforceable');
  });

  it('needs every required grant: an order needs its lines and address too', () => {
    const p = compileSample(perfume);
    const order = idsOf(p, (g) => g.entity === 'Order' && g.action === 'create');
    expect(op(confirming(p, order), 'placeOrder').underGrants).toBe('held');
    const all = idsOf(
      p,
      (g) => ['Order', 'OrderItem', 'Address'].includes(g.entity) && g.action === 'create',
    );
    const c = confirming(p, all);
    expect(
      op(c, 'placeOrder').requirements.map((r) => `${r.kind}:${r.entity}:${r.coverage}`),
    ).toEqual([
      'primary:Order:confirmed-enforceable',
      'nested:OrderItem:confirmed-enforceable',
      'nested:Address:confirmed-enforceable',
    ]);
    expect(op(c, 'placeOrder').underGrants).toBe('executable');
  });

  it('confirmation is not enforcement: a confirmed grant with a precondition still holds', () => {
    const g = b.grants.find((x) => x.entity === 'Appointment' && x.action === 'create')!;
    const pre = grant({
      ...g,
      preconditions: [
        { kind: 'equals', field: { entity: 'Appointment', field: 'status' }, value: 'pending' },
      ],
    });
    const c = { ...b, grants: [...b.grants.filter((x) => x.id !== g.id), confirmed(b, pre)] };
    const p = op(c, 'createAppointment');
    expect(p.requirements[0]!.coverage).toBe('confirmed-unenforceable');
    expect(p.underGrants).toBe('held');
  });
});

describe('T-GRANT-1: assignReviewer needs both grants and stays held for its secondary write', () => {
  const r = compileSample(review);

  it('needs Assignment create and Manuscript update(status), and both are visible', () => {
    const p = op(r, 'assignReviewer');
    expect(
      p.requirements.map(
        (x) => `${x.kind} ${x.action} ${x.entity} ${x.fields.map((f) => f.field).join(',')}`,
      ),
    ).toEqual(['primary create Assignment manuscript,dueAt', 'secondary update Manuscript status']);
    expect(p.requirements.every((x) => x.covering.length > 0 && x.coverage === 'unresolved')).toBe(
      true,
    );
    expect(p.heldToday).toBe(true);
  });

  it('stays held with both grants confirmed as decisions, until secondary writes are enforced', () => {
    const editor = { kind: 'role' as const, role: 'Editor' };
    const assignment = grant({
      principal: editor,
      entity: 'Assignment',
      action: 'create',
      fields: {
        kind: 'list',
        fields: [
          { entity: 'Assignment', field: 'manuscript' },
          { entity: 'Assignment', field: 'dueAt' },
        ],
      },
    });
    const manuscript = grant({
      principal: editor,
      entity: 'Manuscript',
      action: 'update',
      fields: { kind: 'list', fields: [{ entity: 'Manuscript', field: 'status' }] },
    });
    const only = { ...r, grants: [...r.grants, confirmed(r, assignment)] };
    expect(op(only, 'assignReviewer').requirements.map((x) => x.coverage)).toEqual([
      'confirmed-enforceable',
      'unresolved',
    ]);
    const both = { ...only, grants: [...only.grants, confirmed(r, manuscript)] };
    const p = op(both, 'assignReviewer');
    expect(p.requirements.map((x) => x.coverage)).toEqual([
      'confirmed-enforceable',
      'confirmed-enforceable',
    ]);
    expect(p.underGrants).toBe('held');
    expect(p.reasons.join(' ')).toMatch(/secondary writes are enforced from C2-C/);
    expect(p.reasons.join(' ')).toMatch(/does not generate that second write yet/);
  });
});
