import { sql, type SQL } from 'drizzle-orm';
import { ident, withUser } from './db';
import type { Entity, Policy, RuntimeContract, Viewer } from './types';

/** The signed-out caller of public lists (Go Ship's `anon` policies). */
const ANON = 'anon';

/** A role every viewer must be granted in user_roles (it does not act on its own rows). */
const isGranted = (c: RuntimeContract, role: string) => c.roles[role] === 'granted';

/**
 * Does a policy's role apply to the viewer? Guests get only the `anon` policies; a signed-in
 * viewer gets the roles that act on their own rows, plus the roles an admin granted them.
 * Never decided by a role's name.
 */
function applies(c: RuntimeContract, role: string, viewer: Viewer): boolean {
  if (!viewer.id) return role === ANON;
  if (role === ANON || !(role in c.roles)) return false;
  return !isGranted(c, role) || viewer.roles.has(role);
}

/**
 * Which rows the viewer may touch for an action, as SQL (deny by default): `true` for everyone's
 * rows, the owner or tenant condition from the contract, or `null` when nothing is allowed.
 * `only` limits it to some roles' policies (the roles allowed to make a status move).
 */
export function scope(
  c: RuntimeContract,
  entity: string,
  action: Policy['action'],
  viewer: Viewer,
  only?: Set<string>,
): SQL | null {
  const e = c.entities[entity];
  if (!e) return null;
  const conditions: SQL[] = [];
  for (const p of c.policies) {
    if (p.entity !== entity || p.action !== action || !applies(c, p.role, viewer)) continue;
    if (only && !only.has(p.role)) continue;
    if (p.condition === 'all' && !p.where?.length) return sql`true`;
    if (p.condition === 'all') conditions.push(slice(e, p.where));
    if (p.condition === 'own' && e.ownSql) conditions.push(withUser(e.ownSql, viewer.id));
    if (p.condition === 'tenant' && e.tenantSql) conditions.push(withUser(e.tenantSql, viewer.id));
  }
  if (!conditions.length) return null;
  return sql.join(
    conditions.map((x) => sql`(${x})`),
    sql` or `,
  );
}

const CASTS: Record<string, string> = {
  bool: 'boolean',
  int: 'bigint',
  money: 'bigint',
  numeric: 'numeric',
  uuid: 'uuid',
  ref: 'uuid',
  date: 'date',
  timestamptz: 'timestamptz',
};

/** A column compared with a contract value, cast to the column's type (`"is_published" = true`). */
export function equals(e: Entity, column: string, value: unknown): SQL {
  const type = e.columns.find((c) => c.column === column)?.type ?? 'text';
  const cast = CASTS[type];
  return cast
    ? sql`${ident(column)} = ${value}::${sql.raw(cast)}`
    : sql`${ident(column)} = ${value}`;
}

/** A policy's fixed slice: every `column = value` together. */
export function slice(e: Entity, where: Policy['where']): SQL {
  return sql.join(
    where.map((w) => equals(e, w.column, w.value)),
    sql` and `,
  );
}

/** An operation whose roles must all be granted needs one of them. */
export function hasOperationRole(c: RuntimeContract, roles: string[], viewer: Viewer): boolean {
  if (!roles.length || !roles.every((r) => isGranted(c, r))) return true;
  return roles.some((r) => viewer.roles.has(r));
}

export { isGranted };
