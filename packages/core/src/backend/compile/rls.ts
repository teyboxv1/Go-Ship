import type { BackendContractContent, ContractEntity, Policy } from '@go-ship/schemas';
import { pgRoleOf, policyChecksRole, SIGNED_IN } from '../access/roles';
import { ANON } from '../access/needs';
import { tenantEntity, tenantPath } from '../access/tenant-path';
import { ownerColumn, ownerParent } from '../resolve';
import { sqlLiteral } from '../grants/condition-sql';
import { directWriteColumns } from './direct-columns';
import { hiddenColumns, writableColumns } from './grant-columns';
import { HAS_ROLE, noTableDdl, tenantSql } from './helpers-sql';
import { serverControlledColumns } from './invariants/server-columns';
import { linkCheckSql, withLinkCheck } from './linked-rows';
import { lit, q } from './sql';

type C = BackendContractContent;
type PgRole = 'anon' | 'authenticated';

export { ownerColumn, writableColumns };

/**
 * SQL that is true when the signed-in user owns the row. Ownership through parents nests one
 * subquery per level (order line → order → customer), each with its own alias.
 */
export function ownExpr(c: C, e: ContractEntity, depth = 0, row = q(e.table)): string {
  if (e.owner.via === 'self') return `${row}.${q(ownerColumn(e))} = auth.uid()`;
  if (e.owner.via !== 'relation' || depth > 2) return 'false';
  const fk = ownerColumn(e);
  const parent = ownerParent(c.entities, e);
  if (!parent || !fk) return 'false';
  const alias = `p${depth + 1}`;
  return `exists (select 1 from public.${q(parent.table)} ${alias} where ${alias}.id = ${row}.${q(fk)} and ${ownExpr(c, parent, depth + 1, alias)})`;
}

/**
 * SQL that is true when the signed-in user is a member of the row's tenant (C0 task 6): the
 * tenant row itself, a tenant column, or the unique link chain to the tenant (Offer → Listing →
 * Store), one `exists` per hop. `false` when there is no single path (never a guess).
 */
export function tenantPathExpr(
  c: Pick<C, 'entities'>,
  e: ContractEntity,
  row = q(e.table),
  member = (id: string) => `public.is_member(${id})`,
): string {
  const path = tenantPath(c, e);
  if (path.kind === 'self') return member(`${row}.id`);
  if (path.kind !== 'path') return 'false';
  const [first, ...rest] = path.hops;
  if (!rest.length) return member(`${row}.${q(first!.column)}`);
  const joins: string[] = [];
  let prev = `${row}.${q(first!.column)}`;
  rest.forEach((h, i) => {
    const alias = `t${i + 1}`;
    const table = c.entities.find((x) => x.name === h.from)!.table;
    joins.push(`public.${q(table)} ${alias}`);
    joins.push(`${alias}.id = ${prev}`);
    prev = `${alias}.${q(h.column)}`;
  });
  const tables = joins.filter((_, i) => i % 2 === 0).join(', ');
  const conds = joins.filter((_, i) => i % 2 === 1);
  return `exists (select 1 from ${tables} where ${[...conds, member(prev)].join(' and ')})`;
}

/**
 * `is_published = true` slices of a policy, as SQL on this table's columns. A grant's text value
 * (C2-C) is written as hex bytes, so no character of it reaches the SQL text.
 */
const sliceExpr = (e: ContractEntity, p: Policy) =>
  (p.where ?? [])
    .map((w) => {
      const type = e.fields.find((f) => f.column === w.column)?.type;
      const text = p.grant !== undefined && (type === 'text' || type === 'enum');
      return `${q(w.column)} = ${text ? sqlLiteral(w.value) : lit(w.value)}`;
    })
    .join(' and ');

/** A policy's row condition, as SQL on `row` (the table itself in RLS). */
export function condition(c: C, e: ContractEntity, p: Policy, row = q(e.table)): string {
  if (p.condition === 'all') return sliceExpr(e, p) || 'true';
  if (p.condition === 'own') return ownExpr(c, e, 0, row);
  if (p.condition === 'tenant') return tenantPathExpr(c, e, row);
  return 'false';
}

const pgRole = (c: C, role: string): PgRole | null =>
  role === ANON || role === SIGNED_IN || c.roles.some((x) => x.name === role)
    ? pgRoleOf(role)
    : null;

/** The role check for a policy: only for roles users must be granted (never the only guard). */
export const guard = (c: C, p: Policy) =>
  policyChecksRole(c, p) ? `public.has_role(${lit(p.role)})` : '';

/**
 * Reading: the whole row, or — when some columns are staff-only (cost price, margin) — only the
 * other columns, so the browser API never returns them. Until C2 field grants, no app role reads
 * them directly (C0: a role name never reveals a column).
 */
function readGrants(c: C, e: ContractEntity): string[] {
  const hidden = hiddenColumns(c, e);
  if (!hidden.size) return [`grant select on public.${q(e.table)} to anon, authenticated;`];
  const cols = [
    'id',
    ...e.fields.filter((f) => f.column !== 'id' && !hidden.has(f.column)).map((f) => f.column),
  ];
  if (e.audit) cols.push('created_at', 'updated_at');
  return [
    `revoke select on public.${q(e.table)} from anon, authenticated;`,
    `grant select (${cols.map(q).join(', ')}) on public.${q(e.table)} to anon, authenticated;`,
  ];
}

/**
 * Table grants for the Supabase API roles. Writes are granted per column, so status, totals and
 * owners change only through Go Ship's database functions (mass assignment blocked in the DB).
 */
function grantsFor(c: C, e: ContractEntity): string {
  // C3-C1: a capacity counter or a derived value is never granted to API roles (plan §9.1).
  const server = serverControlledColumns(c, e.table);
  // R-D: only what a non-held direct operation accepts, within the grants (direct-columns.ts).
  const granted = (action: 'create' | 'update') =>
    directWriteColumns(c, e, action).filter((col) => !server.has(col));
  const ins = granted('create').map(q).join(', ');
  const upd = granted('update').map(q).join(', ');
  // Delete only where a policy allows it: a stale delete policy from an older revision then has
  // no grant to work with (C0 release fix, existing databases).
  const deletes = c.policies.some((p) => p.entity === e.name && p.action === 'delete');
  return [
    `alter table public.${q(e.table)} enable row level security;`,
    ...readGrants(c, e),
    noTableDdl(e.table),
    // Writes only by the column grants below (signed in); guests never write tables directly.
    `revoke insert, update on public.${q(e.table)} from anon, authenticated;`,
    deletes
      ? `grant delete on public.${q(e.table)} to authenticated;`
      : `revoke delete on public.${q(e.table)} from anon, authenticated;`,
    ...(ins === upd
      ? ins
        ? [`grant insert (${ins}), update (${upd}) on public.${q(e.table)} to authenticated;`]
        : []
      : [
          ...(ins ? [`grant insert (${ins}) on public.${q(e.table)} to authenticated;`] : []),
          ...(upd ? [`grant update (${upd}) on public.${q(e.table)} to authenticated;`] : []),
        ]),
  ].join('\n');
}

/** One Postgres policy per table + action + Postgres role: the contract roles OR-ed together. */
function policiesFor(c: C, e: ContractEntity): string[] {
  const groups = new Map<string, { using: string[]; check: string[] }>();
  for (const p of c.policies.filter((x) => x.entity === e.name)) {
    const role = pgRole(c, p.role);
    if (!role) continue;
    const g = guard(c, p);
    const cond = condition(c, e, p);
    const expr = g
      ? cond === 'true'
        ? g
        : `(${g} and ${cond})`
      : cond === 'true'
        ? 'true'
        : `(${cond})`;
    const key = `${p.action}|${role}`;
    const prev = groups.get(key) ?? { using: [], check: [] };
    // C2-D: the row as written may only reference rows the caller can read (never in USING).
    const check = withLinkCheck(expr, linkCheckSql(c, e, p));
    groups.set(key, {
      using: [...new Set([...prev.using, expr])],
      check: [...new Set([...prev.check, check])],
    });
  }
  const or = (xs: string[]) => (xs.includes('true') ? 'true' : xs.join('\n    or '));
  return [...groups].map(([key, g]) => {
    const [action, role] = key.split('|') as [Policy['action'], PgRole];
    const [expr, check] = [or(g.using), or(g.check)];
    const name = q(`${e.table}_${action}_${role}`);
    const body =
      action === 'read'
        ? `for select to ${role} using (${expr})`
        : action === 'create'
          ? `for insert to ${role} with check (${check})`
          : action === 'update'
            ? `for update to ${role} using (${expr}) with check (${check})`
            : `for delete to ${role} using (${expr})`;
    return `drop policy if exists ${name} on public.${q(e.table)};\ncreate policy ${name} on public.${q(e.table)}\n  ${body};`;
  });
}

/** Junction tables follow their parents: readable when every parent is a catalog; never written (C0). */
function junctionPolicies(c: C, e: ContractEntity): string[] {
  const parents = e.fields
    .filter((f) => f.type === 'ref')
    .map((f) => c.entities.find((x) => x.name === f.ref));
  if (!parents.every((p) => p && p.owner.via === 'none')) return [];
  return [
    `drop policy if exists ${q(`${e.table}_read`)} on public.${q(e.table)};\ncreate policy ${q(`${e.table}_read`)} on public.${q(e.table)}\n  for select to anon, authenticated using (true);`,
  ];
}

/**
 * Access part of the migration: deny by default (RLS on every table), table grants for the two
 * Supabase API roles, role and tenant helpers, then one policy per table/action/role.
 */
export function accessSql(c: C): string {
  const tenant = tenantEntity(c)?.table;
  return [
    '-- Access: row-level security on every table, deny by default.',
    'grant usage on schema public to anon, authenticated;',
    ...(c.roles.length || tenant ? [HAS_ROLE] : []),
    ...(tenant ? [tenantSql(tenant)] : []),
    ...c.entities.flatMap((e) => [
      grantsFor(c, e),
      ...(e.kind === 'junction' ? junctionPolicies(c, e) : policiesFor(c, e)),
    ]),
  ].join('\n\n');
}

// ci-test C: comment-only compiler change (disposable)
// ci-test C: second commit (cancellation)
// ci-test C: third commit (cancels commit 2 run)
