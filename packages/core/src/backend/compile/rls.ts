import type { BackendContractContent, ContractEntity, Policy } from '@go-ship/schemas';
import { lit, q } from './sql';

type C = BackendContractContent;
type PgRole = 'anon' | 'authenticated';

/** The owner column of a row-owned table (`bookings.customer_id` → `customer_id`). */
export const ownerColumn = (e: ContractEntity) =>
  /\.(\w+)$/.exec(e.owner.path.split('→')[0]!.trim())?.[1] ?? '';

/**
 * SQL that is true when the signed-in user owns the row. Ownership through parents nests one
 * subquery per level (order line → order → customer), each with its own alias.
 */
export function ownExpr(c: C, e: ContractEntity, depth = 0, row = q(e.table)): string {
  if (e.owner.via === 'self') return `${row}.${q(ownerColumn(e))} = auth.uid()`;
  if (e.owner.via !== 'relation' || depth > 2) return 'false';
  const fk = ownerColumn(e);
  const parentTable = e.owner.path.split('→')[1]?.trim();
  const parent = c.entities.find((x) => x.table === parentTable);
  if (!parent || !fk) return 'false';
  const alias = `p${depth + 1}`;
  return `exists (select 1 from public.${q(parent.table)} ${alias} where ${alias}.id = ${row}.${q(fk)} and ${ownExpr(c, parent, depth + 1, alias)})`;
}

const tenantExpr = (e: ContractEntity) => `public.is_member(${q(ownerColumn(e))})`;

/** `is_published = true` slices of a policy, as SQL on this table's columns. */
const sliceExpr = (p: Policy) =>
  (p.where ?? []).map((w) => `${q(w.column)} = ${lit(w.value)}`).join(' and ');

function condition(c: C, e: ContractEntity, p: Policy): string {
  if (p.condition === 'all') return sliceExpr(p) || 'true';
  if (p.condition === 'own') return ownExpr(c, e);
  if (p.condition === 'tenant') return tenantExpr(e);
  return 'false';
}

const pgRole = (c: C, role: string): PgRole | null => {
  const r = c.roles.find((x) => x.name === role);
  return !r ? null : r.auth === 'anonymous' ? 'anon' : 'authenticated';
};
const guard = (c: C, role: string) => {
  const r = c.roles.find((x) => x.name === role);
  return r && (r.auth === 'staff' || r.auth === 'admin') ? `public.has_role(${lit(role)})` : '';
};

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
 * other columns, so the browser API never returns them; staff read those through a function.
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
function grantsFor(e: ContractEntity): string {
  const cols = writableColumns(e).map(q).join(', ');
  return [
    `alter table public.${q(e.table)} enable row level security;`,
    ...readGrants(e),
    `revoke insert, update on public.${q(e.table)} from authenticated;`,
    `grant delete on public.${q(e.table)} to authenticated;`,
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

/** Junction tables follow their parents: readable when every parent is public; staff manage them. */
function junctionPolicies(c: C, e: ContractEntity): string[] {
  const parents = e.fields
    .filter((f) => f.type === 'ref')
    .map((f) => c.entities.find((x) => x.name === f.ref));
  const out: string[] = [];
  if (parents.every((p) => p && p.owner.via === 'none'))
    out.push(
      `drop policy if exists ${q(`${e.table}_read`)} on public.${q(e.table)};\ncreate policy ${q(`${e.table}_read`)} on public.${q(e.table)}\n  for select to anon, authenticated using (true);`,
    );
  const staff = c.roles
    .filter((r) => r.auth === 'staff' || r.auth === 'admin')
    .map((r) => `public.has_role(${lit(r.name)})`);
  if (staff.length)
    out.push(
      `drop policy if exists ${q(`${e.table}_manage`)} on public.${q(e.table)};\ncreate policy ${q(`${e.table}_manage`)} on public.${q(e.table)}\n  for all to authenticated using (${staff.join(' or ')}) with check (${staff.join(' or ')});`,
    );
  return out;
}

const HAS_ROLE = `create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null,
  primary key (user_id, role)
);
alter table public.user_roles enable row level security;
drop policy if exists "user_roles_read_own" on public.user_roles;
create policy "user_roles_read_own" on public.user_roles
  for select to authenticated using (user_id = auth.uid());
grant select on public.user_roles to authenticated;

-- Roles are granted by an admin or the service role, never by the user themselves.
create or replace function public.has_role(r text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = r)
$$;`;

const tenantSql = (tenantTable: string) => `create table if not exists public.tenant_members (
  tenant_id uuid not null references public.${q(tenantTable)}(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (tenant_id, user_id)
);
alter table public.tenant_members enable row level security;
drop policy if exists "tenant_members_read_own" on public.tenant_members;
create policy "tenant_members_read_own" on public.tenant_members
  for select to authenticated using (user_id = auth.uid());
grant select on public.tenant_members to authenticated;

create or replace function public.is_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tenant_members where tenant_id = t and user_id = auth.uid())
$$;`;

/**
 * Access part of the migration: deny by default (RLS on every table), table grants for the two
 * Supabase API roles, role and tenant helpers, then one policy per table/action/role.
 */
export function accessSql(c: C): string {
  const staff = c.roles.some((r) => r.auth === 'staff' || r.auth === 'admin');
  const tenantOwned = c.entities.find((e) => e.owner.via === 'tenant');
  const tenantTable = tenantOwned?.fields.find((f) => f.column === ownerColumn(tenantOwned))?.ref;
  const tenant = tenantTable && c.entities.find((e) => e.name === tenantTable)?.table;
  return [
    '-- Access: row-level security on every table, deny by default.',
    'grant usage on schema public to anon, authenticated;',
    ...(staff || tenant ? [HAS_ROLE] : []),
    ...(tenant ? [tenantSql(tenant)] : []),
    ...c.entities.flatMap((e) => [
      grantsFor(e),
      ...(e.kind === 'junction' ? junctionPolicies(c, e) : policiesFor(c, e)),
    ]),
  ].join('\n\n');
}
