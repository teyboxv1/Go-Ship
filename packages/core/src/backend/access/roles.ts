import type { BackendContractContent } from '@go-ship/schemas';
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

/** The Postgres API role a contract role's policies apply to. */
export const pgRoleOf = (role: string): 'anon' | 'authenticated' =>
  role === ANON ? 'anon' : 'authenticated';
