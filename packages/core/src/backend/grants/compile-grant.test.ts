import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { condition } from '../compile/rls';
import { compileSample } from '../test-compile';
import { marketplace, perfume } from '../test-fixtures';
import { compileGaps, grantPolicies, MAX_SLICES } from './compile-grant';
import { grant } from './test-grants';

/*
 * C2-C: one grant → policies all three stacks enforce the same way, or a gap (fail closed).
 * Never a weaker policy: what cannot be compiled exactly is not compiled at all.
 */

const p = compileSample(perfume);
const m = compileSample(marketplace);
const shopper = { kind: 'role' as const, role: 'Shopper' };
const published = { entity: 'Perfume', field: 'published' };
const name = { entity: 'Perfume', field: 'name' };
const entity = (c: BackendContractContent, n: string) => c.entities.find((e) => e.name === n)!;

describe('principals', () => {
  it('maps a role exactly, signed-in users to their own principal, anyone to both callers', () => {
    const roles = (principal: Parameters<typeof grant>[0]['principal']) =>
      grantPolicies(p, grant({ principal, entity: 'Tag', action: 'read' })).map((x) => x.role);
    expect(roles(shopper)).toEqual(['Shopper']);
    expect(roles({ kind: 'signed-in' })).toEqual(['@signed-in']);
    expect(roles({ kind: 'anonymous' })).toEqual(['anon', '@signed-in']);
  });

  it('refuses an app role that could be taken for one of Go Ship callers', () => {
    for (const role of ['anon', '@signed-in']) {
      const g = grant({ principal: { kind: 'role', role }, entity: 'Tag', action: 'read' });
      expect(compileGaps(p, g).join(' ')).toMatch(/cannot be told apart/);
      expect(grantPolicies(p, g)).toEqual([]);
    }
  });
});

describe('scopes', () => {
  it('compiles own only along the owner path, member only along the tenant path', () => {
    const own = p.grants.find((g) => g.entity === 'OrderItem' && g.scope.kind === 'own')!;
    expect(compileGaps(p, own)).toEqual([]);
    expect(grantPolicies(p, own)[0]!.condition).toBe('own');
    const viaAddress = grant({
      principal: shopper,
      entity: 'Order',
      action: 'read',
      scope: {
        kind: 'own',
        path: [
          { entity: 'Order', field: 'address' },
          { entity: 'Address', field: 'id' },
        ],
      },
    });
    expect(compileGaps(p, viaAddress).join(' ')).toMatch(/only along Order's owner path/);
    const member = m.grants.find((g) => g.scope.kind === 'member' && g.entity === 'Offer')!;
    expect(compileGaps(m, member)).toEqual([]);
    expect(grantPolicies(m, member)[0]!.condition).toBe('tenant');
    const short = {
      ...member,
      scope: {
        ...member.scope,
        path: member.scope.kind === 'member' ? member.scope.path.slice(0, 1) : [],
      },
    };
    expect(compileGaps(m, short).join(' ')).toMatch(/own path to its tenant/);
  });

  it('never drops a condition: none on owned or tenant rows', () => {
    const own = p.grants.find((g) => g.entity === 'Order' && g.action === 'read')!;
    const sliced = {
      ...own,
      where: [
        { kind: 'equals' as const, field: { entity: 'Order', field: 'status' }, value: 'paid' },
      ],
    };
    expect(compileGaps(p, sliced).join(' ')).toMatch(/only on grants for every row/);
    expect(grantPolicies(p, sliced)).toEqual([]);
  });
});

describe('conditions', () => {
  it('turns `in` into one policy per value (ORed) and caps the combinations', () => {
    const g = grant({
      principal: shopper,
      entity: 'Perfume',
      action: 'read',
      where: [
        { kind: 'in', field: name, values: ['a', 'b'] },
        { kind: 'equals', field: published, value: true },
      ],
    });
    expect(grantPolicies(p, g).map((x) => x.where)).toEqual([
      [
        { column: 'name', value: 'a' },
        { column: 'published', value: 'true' },
      ],
      [
        { column: 'name', value: 'b' },
        { column: 'published', value: 'true' },
      ],
    ]);
    const many = grant({
      principal: shopper,
      entity: 'Perfume',
      action: 'read',
      where: [
        {
          kind: 'in',
          field: name,
          values: Array.from({ length: MAX_SLICES + 1 }, (_, i) => `v${i}`),
        },
      ],
    });
    expect(compileGaps(p, many).join(' ')).toMatch(/more than 8 combinations/);
  });

  it('writes a grant text value as hex in RLS; C0 slices keep their literal form', () => {
    const hostile = "x'); drop table perfumes; --";
    const g = grant({
      principal: shopper,
      entity: 'Perfume',
      action: 'read',
      where: [{ kind: 'equals', field: name, value: hostile }],
    });
    const sql = condition(p, entity(p, 'Perfume'), grantPolicies(p, g)[0]!);
    expect(sql).toMatch(/^"name" = convert_from\('\\x[0-9a-f]+'::bytea, 'UTF8'\)$/);
    expect(sql).not.toContain('drop');
    const c0 = p.policies.find((x) => x.entity === 'Perfume')!;
    expect(condition(p, entity(p, 'Perfume'), c0)).toBe(`"published" = 'true'`);
  });

  it('keeps an unsupported condition uncompiled', () => {
    const g = grant({
      principal: shopper,
      entity: 'Perfume',
      action: 'read',
      where: [{ kind: 'unsupported', text: 'price > 0' }],
    });
    expect(compileGaps(p, g).length).toBeGreaterThan(0);
    expect(grantPolicies(p, g)).toEqual([]);
  });
});
