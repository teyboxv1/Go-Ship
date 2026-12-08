import type { BackendContractContent, Operation, Policy } from '@go-ship/schemas';
import { ANON } from './needs';

/*
 * Which roles need a role check (`has_role`), from the policies alone — never from a role's name
 * or level (C0 task 5). A role that acts on its own rows is open to every signed-in user: its row
 * scope (own) is the boundary, and the contract has no sign-up role mapping before C2. Every
 * other role must be granted in `user_roles`. A role check only narrows: it is never the only
 * guard on owned or tenant rows.
 *
 * C2-C: a role a confirmed grant names is always checked (`user_roles`, written only by the
 * server), whatever the scope. "Any signed-in user" is its own principal, `SIGNED_IN`: a policy
 * for every signed-in user, with no role check. It is not an app role (an app role with that name
 * makes its grants unenforceable).
 */

type C = Pick<BackendContractContent, 'policies'>;

/** The policy role of the `signed-in` grant principal (every signed-in user, no role check). */
export const SIGNED_IN = '@signed-in';

export function grantedRole(c: C, role: string): boolean {
  if (role === ANON || role === SIGNED_IN) return false;
  if (c.policies.some((p) => p.role === role && p.grant !== undefined)) return true;
  return !c.policies.some((p) => p.role === role && p.condition === 'own');
}

/*
 * C2 remediation: the role check is decided per policy and per operation, never by one switch per
 * role. A grant's policy checks its role; a containment policy kept beside grants (`signedIn`)
 * keeps the containment rule it had before any grant was confirmed. So confirming a grant for one
 * operation never changes who may call another (a guest list, a no-role signed-in user).
 */

/** Does this policy need its role in `user_roles`? */
export function policyChecksRole(c: C, p: Policy): boolean {
  if (p.role === ANON || p.role === SIGNED_IN) return false;
  if (p.grant !== undefined) return true;
  return !p.signedIn && grantedRole(c, p.role);
}

/** Is the role open to every signed-in user for operations confirmed grants do not decide? */
const containmentOpen = (c: C, role: string) =>
  c.policies.some((p) => p.role === role && p.signedIn === true);

/**
 * Must the caller hold one of the operation's roles? Only when every role is checked: for an
 * operation confirmed grants decide, by the grants; for any other, by its containment policies.
 */
export function operationChecksRoles(
  c: Pick<BackendContractContent, 'policies' | 'grantActivated'>,
  op: Pick<Operation, 'id' | 'roles'>,
): boolean {
  if (!op.roles.length) return false;
  const decided = (c.grantActivated ?? []).includes(op.id);
  return op.roles.every((r) => grantedRole(c, r) && (decided || !containmentOpen(c, r)));
}

/** The Postgres API role a contract role's policies apply to. */
export const pgRoleOf = (role: string): 'anon' | 'authenticated' =>
  role === ANON ? 'anon' : 'authenticated';

/**
 * Containment policies kept beside confirmed grants (C2 remediation). A role the grants check that
 * was open to every signed-in user under containment (`c0`, the policies before activation) keeps
 * that rule on its containment policies (`signedIn`), so other operations stay as they were.
 */
export function keepContainmentRoles(c0: C, kept: Policy[], granted: Policy[]): Policy[] {
  const checked = new Set(granted.map((p) => p.role));
  return kept.map((p) =>
    p.role !== ANON && p.role !== SIGNED_IN && checked.has(p.role) && !grantedRole(c0, p.role)
      ? { ...p, signedIn: true as const }
      : p,
  );
}
