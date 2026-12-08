import type { BackendContractContent, Grant } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { SAMPLES, marketplace, perfume } from '../test-fixtures';
import { grantFromPolicy, grantsFromPolicies, PRE_C0 } from './from-policies';
import { effectiveStatus } from './semantics';

/*
 * C2-A, corrections 1 and 4: policy grants describe today's containment as proposals. None is
 * confirmed, the principal is the exact application role named (never a database role), and a
 * role's name carries no meaning: renaming every role changes nothing but the names.
 */

describe.each(SAMPLES.map((s, i) => [i, s] as const))('policy grants: sample %i', (_i, s) => {
  const c = compileSample(s);
  const grants = grantsFromPolicies(c);

  it('proposes, and never confirms', () => {
    expect(grants.length).toBeGreaterThan(0);
    for (const g of grants) {
      expect(g.status).toBe('proposed');
      expect(g.confirmation).toBeNull();
      expect(effectiveStatus(g)).toBe('proposed');
      expect(g.source).toMatchObject({ kind: 'policy', compilerVersion: c.compilerVersion });
    }
  });

  it('names only roles of the app or the signed-out caller', () => {
    const roles = new Set(c.roles.map((r) => r.name));
    for (const g of grants)
      if (g.principal.kind === 'role') expect(roles.has(g.principal.role)).toBe(true);
      else expect(g.principal.kind).toBe('anonymous');
  });

  it('covers each policy exactly by its meaning', () => {
    for (const p of c.policies) {
      const g = grantFromPolicy(c, p);
      expect(grants.map((x) => x.id)).toContain(g.id);
      expect(g).toMatchObject({ entity: p.entity, action: p.action });
    }
  });

  it('infers nothing from role names: renamed roles give the same grants', () => {
    const at = (r: string) => c.roles.findIndex((x) => x.name === r);
    const name = (r: string) => (at(r) >= 0 ? `R${at(r)}` : r);
    const renamed: BackendContractContent = {
      ...c,
      roles: c.roles.map((r) => ({ ...r, name: name(r.name) })),
      policies: c.policies.map((p) => ({ ...p, role: name(p.role) })),
      operations: c.operations.map((o) => ({ ...o, roles: o.roles.map(name) })),
    };
    const forward = (g: Grant): Grant =>
      g.principal.kind === 'role'
        ? { ...g, principal: { ...g.principal, role: name(g.principal.role) } }
        : g;
    const strip = (g: Grant) => ({ ...g, id: '', source: { ...g.source, ref: '' } });
    expect(grantsFromPolicies(renamed).map(strip)).toEqual(grants.map(forward).map(strip));
  });
});

describe('policy grants that do not resolve', () => {
  const c = compileSample(perfume);

  it('leaves a policy for a role that is not in the app unresolved, never mapped to a near name', () => {
    const p = { ...c.policies[0]!, role: 'admin' };
    const g = grantFromPolicy({ ...c, roles: c.roles.filter((r) => r.name !== 'Admin') }, p);
    expect(g.status).toBe('unresolved');
    expect(g.principal).toEqual({ kind: 'role', role: 'admin' });
  });

  it('marks every policy of a pre-C0 compiler unresolved', () => {
    for (const v of ['b0.1', 'b4.9', 'b5.0', 'b5.4']) expect(PRE_C0.test(v)).toBe(true);
    for (const v of ['b5.5', 'c1.b', 'c2.a']) expect(PRE_C0.test(v)).toBe(false);
    const old = grantsFromPolicies({ ...c, compilerVersion: 'b5.4' });
    expect(old.every((g) => g.status === 'unresolved' && g.confirmation === null)).toBe(true);
    expect(old[0]!.unresolvedReasons.join(' ')).toContain('before the C0 containment');
  });

  it('writes a tenant scope as the chain of link fields to the tenant', () => {
    const m = compileSample(marketplace);
    const member = grantsFromPolicies(m).find((g) => g.scope.kind === 'member');
    expect(member?.scope).toEqual({
      kind: 'member',
      path: [
        { entity: 'Offer', field: 'listing' },
        { entity: 'Listing', field: 'storeId' },
      ],
      tenant: 'Store',
    });
  });
});
