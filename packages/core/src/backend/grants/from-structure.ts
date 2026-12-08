import type { BackendContractContent, Grant, Policy } from '@go-ship/schemas';
import { createdBy, operationNeeds } from '../access/needs';
import { scopeOf } from '../access/scope';
import { containAccess } from '../policies';
import { visibilityRules } from '../rules/visibility';
import { grantFromPolicy } from './from-policies';

/*
 * Access containment decided but did not write as a policy (C2 checkpoint B), so that every
 * grant an operation needs is visible:
 * - junction reads, which the RLS compiler allows through a structural policy: proposals, like
 *   any containment policy;
 * - needs containment could scope, of operations held for another reason (assignReviewer's own
 *   Assignment row): no policy grants them today, so they are unresolved suggestions.
 */

type C = Parameters<typeof containAccess>[0] &
  Pick<BackendContractContent, 'roles' | 'policies' | 'compilerVersion' | 'invariants'>;

const key = (p: Policy) =>
  `${p.entity}|${p.action}|${p.role}|${p.condition}|${JSON.stringify(p.where)}`;

export function junctionReadGrants(c: C): Grant[] {
  const needs = operationNeeds(c);
  const out: Grant[] = [];
  for (const n of needs) {
    const e = c.entities.find((x) => x.name === n.entity);
    if (!e || e.kind !== 'junction' || n.action !== 'read') continue;
    const s = scopeOf(c, n, createdBy(needs, n.role));
    if (!s.ok) continue;
    const g = grantFromPolicy(c, {
      entity: e.name,
      action: 'read',
      role: n.role,
      condition: 'all',
      where: [],
    });
    out.push({
      ...g,
      source: { ...g.source, ref: `${g.source.ref} (junction)` } as Grant['source'],
    });
  }
  return out;
}

export function heldScopedGrants(c: C): Grant[] {
  const first = containAccess(c, { visibility: visibilityRules(c as never) }).policies;
  const emitted = new Set(c.policies.map(key));
  return first
    .filter((p) => !emitted.has(key(p)))
    .map((p): Grant => {
      const g = grantFromPolicy(c, p);
      return {
        ...g,
        source: {
          kind: 'containment',
          ref: `${g.source.ref} (held)`,
          compilerVersion: c.compilerVersion,
        },
        status: 'unresolved',
        unresolvedReasons: [
          ...g.unresolvedReasons,
          'Containment can scope this, but every operation that needs it is held for another reason, so no policy grants it today.',
        ],
      };
    });
}
