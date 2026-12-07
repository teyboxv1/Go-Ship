import type { BackendContractContent, ContractEntity, Operation, Policy } from '@go-ship/schemas';
import { grantedRole, SIGNED_IN } from '../access/roles';
import { condition, guard } from './rls';
import { lit, q } from './sql';

/*
 * Who may call a compiled database function (C0 task 5c). Write functions run as their owner
 * (RLS does not apply), so their guard is the only access check and equals the policy scope:
 * the same row condition the policy for (role, table, action) uses, never a role check alone.
 */

type C = BackendContractContent;

/**
 * Policies a caller with one of `roles` acts under. C2-C: "every signed-in user" grants apply to
 * any role (as in the runtimes), except for status moves, which name the roles that make them.
 */
const actsUnder = (p: Policy, roles: string[], signedIn: boolean) =>
  roles.includes(p.role) || (signedIn && roles.length > 0 && p.role === SIGNED_IN);

/**
 * Rows a caller with one of `roles` may touch for `action`, as SQL on `row`: the OR of each
 * role's policies (with its role check). `false` when no role has a policy (never emitted then).
 */
export function rowGuard(
  c: C,
  e: ContractEntity,
  roles: string[],
  action: Policy['action'],
  row = q(e.table),
  policies: Policy[] = c.policies,
  signedIn = true,
): string {
  const parts = policies
    .filter((p) => p.entity === e.name && p.action === action && actsUnder(p, roles, signedIn))
    .map((p) => {
      const g = guard(c, p.role);
      const cond = condition(c, e, p, row);
      return g ? (cond === 'true' ? g : `(${g} and ${cond})`) : `(${cond})`;
    });
  return parts.length ? [...new Set(parts)].join(' or ') : 'false';
}

/**
 * The check on the row as written (the `WITH CHECK` of a policy): a new or changed row must still
 * be in the caller's scope, so it cannot point at another tenant's store or another user's order.
 * An owner column the function fills with the caller's id needs no check (it is the caller).
 */
export function newRowCheck(
  c: C,
  e: ContractEntity,
  roles: string[],
  action: 'create' | 'update',
  serverOwner: boolean,
  signedIn = true,
): string[] {
  const own = (p: Policy) => p.condition === 'own' && e.owner.via === 'self' && serverOwner;
  const scoped = c.policies.filter(
    (p) => p.entity === e.name && p.action === action && actsUnder(p, roles, signedIn),
  );
  if (scoped.length && scoped.every(own) && !scoped.some((p) => grantedRole(c, p.role))) return [];
  const policies = scoped.map((p): Policy => (own(p) ? { ...p, condition: 'all', where: [] } : p));
  const expr = rowGuard(c, e, roles, action, q(e.table), policies, signedIn);
  return [
    `  if not exists (select 1 from public.${q(e.table)} where id = (result->>'id')::uuid and (${expr})) then`,
    ...deny(
      `Not allowed: this ${e.name} is outside what you may ${action === 'create' ? 'add' : 'change'}`,
    ),
    `  end if;`,
  ];
}

export const deny = (msg: string, code = '42501') => [
  `    raise exception ${lit(msg)} using errcode = ${lit(code)};`,
];

/** Sign-in, then a role check when every role of the operation must be granted. */
export function guards(c: C, op: Operation): string[] {
  const out: string[] = [];
  if (op.exposure !== 'public')
    out.push(`  if auth.uid() is null then`, ...deny('Sign in first'), `  end if;`);
  if (op.roles.length && op.roles.every((r) => grantedRole(c, r)))
    out.push(
      `  if not (${op.roles.map((r) => `public.has_role(${lit(r)})`).join(' or ')}) then`,
      ...deny(`Only ${op.roles.join(' or ')} can do this`),
      `  end if;`,
    );
  return out;
}

/** Rows a status move may touch: only the roles that make it (never "every signed-in user"). */
export const moveGuard = (c: C, e: ContractEntity, by: string[]) =>
  rowGuard(c, e, by, 'update', q(e.table), c.policies, false);
