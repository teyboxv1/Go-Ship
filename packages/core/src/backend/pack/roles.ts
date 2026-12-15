import type { BackendContractContent } from '@go-ship/schemas';
import { grantedRole } from '../access/roles';
import { unprovisionable } from '../decisions/provisioning';
import { undecidedSignUp } from '../decisions/sign-up';

/*
 * C2-E "Giving people a role": a confirmed permission for a role says what holders may do, never
 * who holds it. The generated app reads roles from `user_roles`, which no API caller may write,
 * so the owner assigns them from the database, or decides once that sign-up gives them (the
 * registration policy, written by a database trigger in the same transaction as the account).
 */

type C = BackendContractContent;

const HOW: Partial<Record<C['target'], string>> = {
  supabase: 'Supabase SQL editor (it runs as the owner)',
  typescript: "database's own console, as the database owner (not the app's API)",
  laravel: "database's own console, as the database owner (not an HTTP route)",
};

const backfill = (c: C, roles: string[]) =>
  `insert into public.user_roles (user_id, role) select u.id, r from ${
    c.target === 'supabase' ? 'auth.users' : 'public.users'
  } u cross join unnest(array[${roles.map((r) => `'${r.replace(/'/g, "''")}'`).join(', ')}]) r on conflict do nothing;`;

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
  const bold = (xs: string[]) => xs.map((r) => `**${r}**`).join(', ');
  const given = (c.signUp?.roles ?? []).filter((r) => roles.includes(r));
  const other = roles.filter((r) => !given.includes(r));
  const open = undecidedSignUp(c).filter((r) => roles.includes(r));
  return [
    '',
    '## Giving people a role',
    `Your confirmed permissions check these roles: ${bold(roles)}. The app has no route that gives a role, so nobody can give one to themselves.`,
    ...(given.length
      ? [
          `Sign-up gives every new account ${bold(given)}, as you decided: the migration adds a database trigger that writes it together with the account. Do not add a role field to the sign-up form. Accounts made before this revision keep the roles they have; to give them these too, run once as the database owner: \`${backfill(c, given)}\``,
        ]
      : []),
    ...(other.length
      ? [`Nobody has ${bold(other)} until you give it: a new account gets 403 where it is needed.`]
      : []),
    ...(open.length
      ? [
          `You can let sign-up give ${bold(open)}: decide it in Go Ship (Backend page, Roles; or the \`set_sign_up_roles\` tool), then generate the pack again.`,
        ]
      : []),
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
