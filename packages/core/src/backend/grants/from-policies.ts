import type {
  BackendContractContent,
  ContractEntity,
  FieldRef,
  Grant,
  GrantScope,
  Policy,
  Principal,
} from '@go-ship/schemas';
import { ANON } from '../access/needs';
import { tenantEntity, tenantPath } from '../access/tenant-path';
import { conditionsFromWhere } from './conditions';
import { grantId, hasUnsupported } from './semantics';

/*
 * Grant proposals from the contract's own C0/C1 containment policies (C2 checkpoint A). They
 * describe the access the contract has today so a person can confirm, narrow or deny it in C2-E.
 * Every one is `proposed` (correction 1: nothing becomes confirmed by being inferred), and a policy
 * from a compiler before C0 gives an `unresolved` grant: those policies were the vulnerable ones.
 */

type C = Pick<
  BackendContractContent,
  'entities' | 'roles' | 'policies' | 'stateMachines' | 'compilerVersion'
>;

/** Compilers before the C0 containment (b0 … b5.4): their policies trusted role names. */
export const PRE_C0 = /^b(?:[0-4]\.\d+|5\.[0-4])$/;

/** The principal a policy names: the signed-out caller, or an application role by its exact name. */
function principalOf(c: C, role: string): Principal | null {
  if (role === ANON) return { kind: 'anonymous' };
  return c.roles.some((r) => r.name === role) ? { kind: 'role', role } : null;
}

const fieldOfColumn = (e: ContractEntity | undefined, column: string): FieldRef | null => {
  const f = e?.fields.find((x) => x.column === column);
  return e && f ? { entity: e.name, field: f.name } : null;
};

/** The rows a policy condition covers, as a grant scope; a reason when it cannot be written as one. */
function scopeOf(c: C, e: ContractEntity, p: Policy): { scope: GrantScope; reasons: string[] } {
  if (p.condition === 'all') return { scope: { kind: 'all' }, reasons: [] };
  if (p.condition === 'none') return { scope: { kind: 'none' }, reasons: [] };
  if (p.condition === 'own')
    return e.owner.path.length
      ? { scope: { kind: 'own', path: e.owner.path }, reasons: [] }
      : { scope: { kind: 'own', path: [] }, reasons: [`${e.name} has no owner path.`] };
  const tenant = tenantEntity(c);
  const route = tenantPath(c, e);
  if (!tenant || (route.kind !== 'path' && route.kind !== 'self'))
    return {
      scope: { kind: 'member', path: [], tenant: tenant?.name ?? '' },
      reasons: [`${e.name} does not reach one tenant table through its links.`],
    };
  if (route.kind !== 'path')
    return { scope: { kind: 'member', path: [], tenant: tenant.name }, reasons: [] };
  const path = route.hops.map((h) =>
    fieldOfColumn(
      c.entities.find((x) => x.name === h.from),
      h.column,
    ),
  );
  return path.every((x): x is FieldRef => x !== null)
    ? { scope: { kind: 'member', path, tenant: tenant.name }, reasons: [] }
    : {
        scope: { kind: 'member', path: [], tenant: tenant.name },
        reasons: [`A link of ${e.name} does not resolve.`],
      };
}

export function grantFromPolicy(c: C, p: Policy): Grant {
  const e = c.entities.find((x) => x.name === p.entity);
  const reasons: string[] = [];
  const principal = principalOf(c, p.role);
  if (!principal) reasons.push(`${p.role} is not a role of this app.`);
  if (!e) reasons.push(`${p.entity} is not a table of this app.`);
  if (PRE_C0.test(c.compilerVersion))
    reasons.push(
      `This policy was derived by compiler ${c.compilerVersion}, before the C0 containment; Go Ship derives it again before it can be proposed.`,
    );
  const scoped = e ? scopeOf(c, e, p) : { scope: { kind: 'none' } as GrantScope, reasons: [] };
  reasons.push(...scoped.reasons);
  const meaning = {
    principal: principal ?? { kind: 'role' as const, role: p.role },
    entity: p.entity,
    action: p.action,
    scope: scoped.scope,
    where: e ? conditionsFromWhere(e, p.where, c.stateMachines) : [],
    fields: { kind: 'all-allowed' as const },
    preconditions: [],
  };
  if (hasUnsupported(meaning)) reasons.push('A fixed slice of rows could not be typed.');
  return {
    id: grantId(meaning),
    ...meaning,
    markedCritical: false,
    source: {
      kind: 'policy',
      ref: `${p.entity}.${p.action}.${p.role}.${p.condition}`,
      compilerVersion: c.compilerVersion,
    },
    status: reasons.length ? 'unresolved' : 'proposed',
    unresolvedReasons: reasons,
    confirmation: null,
  };
}

/** One proposal per distinct policy meaning, in the policies' order. */
export function grantsFromPolicies(c: C): Grant[] {
  const out = new Map<string, Grant>();
  for (const p of c.policies) {
    const g = grantFromPolicy(c, p);
    if (!out.has(g.id)) out.set(g.id, g);
  }
  return [...out.values()];
}
