import { sql, type SQL } from 'drizzle-orm';
import { ident, withUser } from './db';
import type { Entity, Operation, Policy, RuntimeContract, Viewer } from './types';

/** The signed-out caller of public lists (Go Ship's `anon` policies). */
const ANON = 'anon';

/**
 * Does a policy apply to the viewer? Guests get only the `anon` policies; a signed-in viewer gets
 * the policies whose role is not checked, plus those of the roles an admin granted them. The check
 * is decided per policy by Go Ship (`checked`), never by a role's name or one switch per role.
 */
export function applies(c: RuntimeContract, p: Policy, viewer: Viewer): boolean {
  if (!viewer.id) return p.role === ANON;
  if (p.role === ANON || !(p.role in c.roles)) return false;
  return !p.checked || viewer.roles.has(p.role);
}

/**
 * Does a read rule serve this operation? A rule made for some operations (`operations`) serves
 * only those, never another list of the same table. A list that checks its roles reads under
 * those roles' rules only: "incoming requests" (Tool owner) never adds what the same person may
 * see as a borrower.
 */
export function serves(p: Policy, op: Operation | null): boolean {
  if (p.operations && !(op && p.operations.includes(op.id))) return false;
  if (!op || op.kind !== 'list' || !op.checkRoles || p.entity !== op.entity) return true;
  return op.roles.includes(p.role) || !p.checked;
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
  /** The list being served; its read rules are the ones that serve it (`serves`). */
  op: Operation | null = null,
): SQL | null {
  const e = c.entities[entity];
  if (!e) return null;
  const conditions: SQL[] = [];
  for (const p of c.policies) {
    if (p.entity !== entity || p.action !== action || !applies(c, p, viewer)) continue;
    if (only && !only.has(p.role)) continue;
    if (action === 'read' && !serves(p, op)) continue;
    if (p.condition === 'all' && !p.where?.length) return sql`true`;
    if (p.condition === 'all') conditions.push(slice(e, p.where));
    if (p.condition === 'own' && p.party)
      conditions.push(sql`${ident(e.table)}.${ident(p.party)} = ${viewer.id}::uuid`);
    else if (p.condition === 'own' && e.ownSql) conditions.push(withUser(e.ownSql, viewer.id));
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

/** An operation Go Ship marks as role-checked (`checkRoles`) needs one of its roles. */
export function hasOperationRole(op: Operation, viewer: Viewer): boolean {
  if (!op.checkRoles) return true;
  return op.roles.some((r) => viewer.roles.has(r));
}
