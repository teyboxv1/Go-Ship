import type { BackendContractContent } from '@go-ship/schemas';
import { grantedRole } from '../access/roles';
import { unprovisionable } from '../decisions/provisioning';

/*
 * C2-E "Giving people a role": a confirmed permission for a role says what holders may do, never
 * who holds it. The generated app reads roles from `user_roles`, which no API caller may write,
 * so the owner assigns them from the database. Sign-up never assigns a role.
 */

type C = BackendContractContent;

const HOW: Partial<Record<C['target'], string>> = {
  supabase: 'Supabase SQL editor (it runs as the owner)',
  typescript: "database's own console, as the database owner (not the app's API)",
  laravel: "database's own console, as the database owner (not an HTTP route)",
};

/**
 * Roles that generated rules from confirmed permissions check (the grant became a policy), with
 * how the owner assigns them. A confirmed permission that generates nothing changes nothing.
 */
export function rolesSection(c: C): string[] {
  const confirmed = new Set(c.grants.filter((g) => g.status === 'confirmed').map((g) => g.id));
  const roles = [
    ...new Set(
      c.policies
        .filter((p) => p.grant !== undefined && confirmed.has(p.grant))
        .map((p) => p.role)
        .filter((r) => !unprovisionable(c, r) && grantedRole(c, r)),
    ),
  ].sort();
  if (!roles.length) return [];
  return [
    '',
    '## Giving people a role',
    `Your confirmed permissions check these roles: ${roles.map((r) => `**${r}**`).join(', ')}. Nobody has them until you give them. Sign-up never gives a role, and the app has no route that does, so nobody can give one to themselves.`,
    `Give a role from the ${HOW[c.target] ?? "database's own console, as the database owner"}:`,
    '```sql',
    ...roles.map(
      (r) =>
        `insert into public.user_roles (user_id, role) values ('<the person''s user id>', '${r}');`,
    ),
    '```',
    'Take it away with `delete from public.user_roles where user_id = ... and role = ...`. Only give a role to people you trust with everything it allows.',
  ];
}
