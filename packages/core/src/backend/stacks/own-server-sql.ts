import type { BackendContractContent } from '@go-ship/schemas';

/**
 * SQL every own server (TypeScript, Laravel) adds after the shared Postgres core: roles (granted by
 * an admin, never self-assigned), shop/vendor membership, and safe retries. Safe to run twice.
 */
export const SERVER_SQL = `-- Roles, tenant membership and idempotency (checked by the server code).
create table if not exists public.user_roles (
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null,
  primary key (user_id, role)
);
create table if not exists public.idempotency_keys (
  key text not null,
  operation text not null,
  user_id uuid,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (key, operation)
);`;

export const tenantMembersSql = (
  tenantTable: string,
) => `create table if not exists public.tenant_members (
  tenant_id uuid not null references public."${tenantTable}"(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  primary key (tenant_id, user_id)
);`;

/** The tenant table (a shop, a store) when some rows belong to a tenant. */
export function tenantTable(c: BackendContractContent): string | undefined {
  const owned = c.entities.find((e) => e.owner.via === 'tenant');
  const col = owned && /\.(\w+)$/.exec(owned.owner.path)?.[1];
  const ref = owned?.fields.find((f) => f.column === col)?.ref;
  return ref ? c.entities.find((e) => e.name === ref)?.table : undefined;
}
