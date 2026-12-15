import type { BackendContractContent, Grant, RoleProvisioning } from '@go-ship/schemas';
import { ANON } from '../access/needs';
import { grantedRole, SIGNED_IN } from '../access/roles';
import { roleSignUp } from './sign-up';

/*
 * C2-E role provisioning. A role named by a confirmed permission says what holders may do, never
 * who holds it. Generated apps keep roles in `user_roles`, which no API caller may write (C2-D
 * privileges; the runtimes have no route for it): only the project owner assigns a role, from
 * the database or an admin command, or by deciding that sign-up gives it (sign-up.ts). Nobody can
 * assign one to themselves. A role that cannot be held by an account (a signed-out visitor role, a name Go Ship
 * uses for its own callers, a role the app does not have) cannot be provisioned: a permission
 * for it is unsupported, so operations that need it stay held.
 */

type C = BackendContractContent;

/** Why a role cannot be given to accounts safely, or null when the owner can assign it. */
export function unprovisionable(c: Pick<C, 'roles'>, role: string): string | null {
  if (role === ANON || role === SIGNED_IN)
    return `${role} is a name Go Ship uses for its own callers, not a role accounts can hold.`;
  const r = c.roles.find((x) => x.name === role);
  if (!r) return `The app has no ${role} role.`;
  if (r.auth === 'anonymous')
    return `${role} is for signed-out visitors: an account cannot be given it.`;
  return null;
}

/** Roles the permissions name, with how they are provisioned and the operations needing them. */
export function roleProvisioning(c: C, grants: Grant[]): RoleProvisioning[] {
  const roles = [
    ...new Set(grants.flatMap((g) => (g.principal.kind === 'role' ? [g.principal.role] : []))),
  ].sort();
  return roles.map((role) => {
    const why = unprovisionable(c, role);
    const signUp = roleSignUp(c, role);
    return {
      role,
      mode: why ? 'unavailable' : 'operator',
      reason:
        why ??
        (signUp.given
          ? `Every new account gets the ${role} role, as you decided. You can also give it or take it away from the database (see the pack).`
          : `Only you (the project owner) can give people the ${role} role, from the database or an admin command (see the pack). Sign-up does not give it and nobody can give it to themselves.`),
      operations: c.operations.filter((o) => o.roles.includes(role)).map((o) => o.id),
      signUp,
    };
  });
}

/** Go Ship's default rules do not check this role today: confirming makes it required. */
export const roleNewlyRequired = (c: C, g: Grant) =>
  g.principal.kind === 'role' &&
  !unprovisionable(c, g.principal.role) &&
  !grantedRole(c, g.principal.role);
