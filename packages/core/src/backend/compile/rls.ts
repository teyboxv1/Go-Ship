import type { BackendContractContent, ContractEntity, Policy } from '@go-ship/schemas';
import { grantedRole, pgRoleOf } from '../access/roles';
import { ANON } from '../access/needs';
import { tenantEntity, tenantPath } from '../access/tenant-path';
import { ownerColumn, ownerParent } from '../resolve';
import { HAS_ROLE, tenantSql } from './helpers-sql';
import { lit, q } from './sql';

type C = BackendContractContent;
type PgRole = 'anon' | 'authenticated';

export { ownerColumn };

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

/** `is_published = true` slices of a policy, as SQL on this table's columns. */
const sliceExpr = (p: Policy) =>
  (p.where ?? []).map((w) => `${q(w.column)} = ${lit(w.value)}`).join(' and ');

/** A policy's row condition, as SQL on `row` (the table itself in RLS). */
export function condition(c: C, e: ContractEntity, p: Policy, row = q(e.table)): string {
  if (p.condition === 'all') return sliceExpr(p) || 'true';
  if (p.condition === 'own') return ownExpr(c, e, 0, row);
  if (p.condition === 'tenant') return tenantPathExpr(c, e, row);
  return 'false';
}

const pgRole = (c: C, role: string): PgRole | null =>
  role === ANON || c.roles.some((x) => x.name === role) ? pgRoleOf(role) : null;

/** The role check for a policy: only for roles users must be granted (never the only guard). */
export const guard = (c: C, role: string) =>
  grantedRole(c, role) ? `public.has_role(${lit(role)})` : '';

/** Columns a signed-in user may write directly: never the id, the owner or server-only fields. */
export const writableColumns = (e: ContractEntity) =>
  e.fields
    .filter(
      (f) =>
        f.column !== 'id' &&
        !f.serverOnly &&
        !(e.owner.via === 'self' && f.column === ownerColumn(e)),
    )
    .map((f) => f.column);

/**
 * Reading: the whole row, or — when some columns are staff-only (cost price, margin) — only the
 * other columns, so the browser API never returns them. Until C2 field grants, no app role reads
 * them directly (C0: a role name never reveals a column).
 */
function readGrants(e: ContractEntity): string[] {
  const hidden = e.fields.some((f) => f.staffOnly);
  if (!hidden) return [`grant select on public.${q(e.table)} to anon, authenticated;`];
  const cols = [
    'id',
    ...e.fields.filter((f) => f.column !== 'id' && !f.staffOnly).map((f) => f.column),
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
  const cols = writableColumns(e).map(q).join(', ');
  // Delete only where a policy allows it: a stale delete policy from an older revision then has
  // no grant to work with (C0 release fix, existing databases).
  const deletes = c.policies.some((p) => p.entity === e.name && p.action === 'delete');
  return [
    `alter table public.${q(e.table)} enable row level security;`,
    ...readGrants(e),
    `revoke insert, update on public.${q(e.table)} from authenticated;`,
    deletes
      ? `grant delete on public.${q(e.table)} to authenticated;`
      : `revoke delete on public.${q(e.table)} from anon, authenticated;`,
    ...(cols
      ? [`grant insert (${cols}), update (${cols}) on public.${q(e.table)} to authenticated;`]
      : []),
  ].join('\n');
}

/** One Postgres policy per table + action + Postgres role: the contract roles OR-ed together. */
function policiesFor(c: C, e: ContractEntity): string[] {
  const groups = new Map<string, string[]>();
  for (const p of c.policies.filter((x) => x.entity === e.name)) {
    const role = pgRole(c, p.role);
    if (!role) continue;
    const g = guard(c, p.role);
    const cond = condition(c, e, p);
    const expr = g
      ? cond === 'true'
        ? g
        : `(${g} and ${cond})`
      : cond === 'true'
        ? 'true'
        : `(${cond})`;
    const key = `${p.action}|${role}`;
    groups.set(key, [...new Set([...(groups.get(key) ?? []), expr])]);
  }
  return [...groups].map(([key, exprs]) => {
    const [action, role] = key.split('|') as [Policy['action'], PgRole];
    const expr = exprs.includes('true') ? 'true' : exprs.join('\n    or ');
    const name = q(`${e.table}_${action}_${role}`);
    const body =
      action === 'read'
        ? `for select to ${role} using (${expr})`
        : action === 'create'
          ? `for insert to ${role} with check (${expr})`
          : action === 'update'
            ? `for update to ${role} using (${expr}) with check (${expr})`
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
