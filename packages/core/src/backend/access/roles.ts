import type { BackendContractContent } from '@go-ship/schemas';
import { ANON } from './needs';

/*
 * Which roles need a role check (`has_role`), from the policies alone — never from a role's name
 * or level (C0 task 5). A role that acts on its own rows is open to every signed-in user: its row
 * scope (own) is the boundary, and the contract has no sign-up role mapping before C2. Every
 * other role must be granted in `user_roles`. A role check only narrows: it is never the only
 * guard on owned or tenant rows.
 */

type C = Pick<BackendContractContent, 'policies'>;

export function grantedRole(c: C, role: string): boolean {
  if (role === ANON) return false;
  return !c.policies.some((p) => p.role === role && p.condition === 'own');
}

/** The Postgres API role a contract role's policies apply to. */
export const pgRoleOf = (role: string): 'anon' | 'authenticated' =>
  role === ANON ? 'anon' : 'authenticated';
