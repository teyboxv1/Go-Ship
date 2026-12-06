import type { Grant } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { barber, clinic } from '../test-fixtures';
import { criticalBecause } from './critical';
import { grantReport } from './report';
import { confirmed, findingsFor, grant } from './test-grants';

/* C2-B validators: field-enforceable, grant-widen and overlaps, on real samples. */

const b = compileSample(barber);

describe('field-enforceable and forbidden fields', () => {
  it('refuses a write of a server-controlled field and a status outside a move', () => {
    const owner = grant({
      principal: { kind: 'role', role: 'Customer' },
      entity: 'Appointment',
      action: 'create',
      scope: b.grants.find((g) => g.entity === 'Appointment')!.scope,
      fields: {
        kind: 'list',
        fields: [
          { entity: 'Appointment', field: 'customerId' },
          { entity: 'Appointment', field: 'status' },
        ],
      },
    });
    const f = findingsFor(b, owner).find((x) => x.check === 'field-enforceable');
    expect(f?.message).toMatch(/create customerId, status, which only the server sets/);
  });

  it('refuses role-dependent fields on a direct Supabase table write, not on the TypeScript runtime', () => {
    const enforceableOn = (target: 'supabase' | 'typescript', extra: Grant[]) => {
      const c = compileSample(clinic, target);
      expect(c.operations.find((o) => o.id === 'changeVisitReason')!.transport).toBe(
        target === 'supabase' ? 'table' : 'http',
      );
      const patient = c.grants.find(
        (g) => g.entity === 'Visit' && g.action === 'update' && g.source.kind === 'policy',
      )!;
      const base = c.grants.filter(
        (g) => !(g.entity === 'Visit' && g.action === 'update' && g.id !== patient.id),
      );
      return grantReport({ ...c, grants: [...base, ...extra] }).grants.find(
        (x) => x.id === patient.id,
      )!.enforceable;
    };
    const doctor = grant({
      principal: { kind: 'role', role: 'Doctor' },
      entity: 'Visit',
      action: 'update',
      fields: { kind: 'list', fields: [{ entity: 'Visit', field: 'status' }] },
    });
    expect(enforceableOn('supabase', [])).toBe(true);
    expect(enforceableOn('supabase', [doctor])).toBe(false);
    expect(enforceableOn('typescript', [doctor])).toBe(true);
  });
});

describe('grant-widen and overlaps (grants combine with OR)', () => {
  const ownScope = b.grants.find(
    (g) => g.entity === 'Appointment' && g.scope.kind === 'own',
  )!.scope;
  const customer = { kind: 'role' as const, role: 'Customer' };

  it('flags every row of an owned table for every signed-in user as critical, until confirmed', () => {
    const wide = grant({ principal: { kind: 'signed-in' }, entity: 'Appointment', action: 'read' });
    const f = findingsFor(b, wide);
    expect(f.find((x) => x.check === 'grant-widen')?.message).toMatch(
      /Critical: Appointment rows belong to users/,
    );
    expect(
      f.some(
        (x) =>
          x.check === 'grant-overlap' && /makes .* moot/.test(x.message) && x.status === 'judgment',
      ),
    ).toBe(true);
    const after = findingsFor(b, confirmed(b, wide)).filter((x) => x.check === 'grant-widen');
    expect(after.some((x) => /Critical/.test(x.message))).toBe(false);
    // Still reported: no operation reads Appointment rows, so the grant only widens access.
    expect(after.some((x) => /no operation uses/.test(x.message))).toBe(true);
  });

  it('reports a `none` grant that denies nothing next to another grant', () => {
    const deny = grant({
      principal: customer,
      entity: 'Appointment',
      action: 'read',
      scope: { kind: 'none' },
    });
    expect(findingsFor(b, deny).find((x) => x.check === 'grant-overlap')?.message).toMatch(
      /combine with OR/,
    );
  });

  it('adds up the fields of two grants on the same rows', () => {
    const one = grant({
      principal: customer,
      entity: 'Appointment',
      action: 'update',
      scope: ownScope,
      fields: { kind: 'list', fields: [{ entity: 'Appointment', field: 'startsAt' }] },
    });
    const two = grant({
      principal: { kind: 'signed-in' },
      entity: 'Appointment',
      action: 'update',
      scope: ownScope,
      fields: { kind: 'list', fields: [{ entity: 'Appointment', field: 'endsAt' }] },
    });
    const r = grantReport({ ...b, grants: [...b.grants, one, two] });
    expect(
      r.findings.find(
        (x) =>
          x.check === 'grant-overlap' && x.grants.includes(one.id) && x.grants.includes(two.id),
      )?.message,
    ).toMatch(/together they allow Appointment.endsAt, Appointment.startsAt/);
  });

  it('treats a table without personal-data flags as possibly private (unknown sensitive fields)', () => {
    const everyone = grant({ principal: { kind: 'anonymous' }, entity: 'Barber', action: 'read' });
    expect(b.entities.find((e) => e.name === 'Barber')!.fields.some((f) => f.pii)).toBe(false);
    expect(criticalBecause(b, everyone).join(' ')).toMatch(
      /cannot know which of its fields are private/,
    );
    const flagged = {
      ...b,
      entities: b.entities.map((e) =>
        e.name === 'Barber' ? { ...e, fields: e.fields.map((f) => ({ ...f, pii: true })) } : e,
      ),
    };
    expect(criticalBecause(flagged, everyone).length).toBeGreaterThan(
      criticalBecause(b, everyone).length,
    );
  });
});
