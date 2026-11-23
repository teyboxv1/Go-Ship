import type { BackendContractContent, ContractEntity, Operation } from '@go-ship/schemas';
import { ownExpr } from './rls';
import { lit } from './sql';

/* Who may call a compiled database function: sign-in, staff roles and row ownership. */

type C = BackendContractContent;

const staffRole = (c: C, name: string) =>
  c.roles.some((r) => r.name === name && (r.auth === 'staff' || r.auth === 'admin'));
const userRole = (c: C, name: string) => c.roles.some((r) => r.name === name && r.auth === 'user');

/** Who may act on an existing row: staff by role, users only on rows they own. */
export function rowGuard(c: C, e: ContractEntity, roles: string[]): string {
  const parts = roles.map((r) =>
    staffRole(c, r)
      ? `public.has_role(${lit(r)})`
      : userRole(c, r)
        ? `(${ownExpr(c, e)})`
        : 'false',
  );
  return parts.length ? [...new Set(parts)].join(' or ') : 'false';
}

export const deny = (msg: string, code = '42501') => [
  `    raise exception ${lit(msg)} using errcode = ${lit(code)};`,
];

export function guards(c: C, op: Operation): string[] {
  const out: string[] = [];
  if (op.exposure !== 'public')
    out.push(`  if auth.uid() is null then`, ...deny('Sign in first'), `  end if;`);
  if (op.roles.length && op.roles.every((r) => staffRole(c, r)))
    out.push(
      `  if not (${op.roles.map((r) => `public.has_role(${lit(r)})`).join(' or ')}) then`,
      ...deny(`Only ${op.roles.join(' or ')} can do this`),
      `  end if;`,
    );
  return out;
}
