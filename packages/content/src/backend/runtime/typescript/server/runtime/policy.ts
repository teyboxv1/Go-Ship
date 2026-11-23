import { sql, type SQL } from 'drizzle-orm';
import { ident, withUser } from './db';
import type { Entity, Policy, RuntimeContract, Viewer } from './types';

const isStaff = (c: RuntimeContract, role: string) =>
  c.roles[role] === 'staff' || c.roles[role] === 'admin';

/** Does this contract role apply to the viewer? Guests get guest roles; users get user roles + granted staff roles. */
function applies(c: RuntimeContract, role: string, viewer: Viewer): boolean {
  const auth = c.roles[role];
  if (!viewer.id) return auth === 'anonymous';
  if (auth === 'user') return true;
  return isStaff(c, role) && viewer.roles.has(role);
}

/**
 * Which rows the viewer may touch for an action, as SQL (deny by default): `true` for everyone's
 * rows, the owner or tenant condition from the contract, or `null` when nothing is allowed.
 */
export function scope(
  c: RuntimeContract,
  entity: string,
  action: Policy['action'],
  viewer: Viewer,
): SQL | null {
  const e = c.entities[entity];
  if (!e) return null;
  const conditions: SQL[] = [];
  for (const p of c.policies) {
    if (p.entity !== entity || p.action !== action || !applies(c, p.role, viewer)) continue;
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

/** A staff-only operation needs one of its roles. */
export function hasOperationRole(c: RuntimeContract, roles: string[], viewer: Viewer): boolean {
  if (!roles.length || !roles.every((r) => isStaff(c, r))) return true;
  return roles.some((r) => viewer.roles.has(r));
}

export { isStaff };
