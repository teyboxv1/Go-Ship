import { q } from './sql';

/*
 * Role and tenant helpers (C0 task 6b): `security definer` with an empty search_path and every
 * object schema-qualified, so nothing created in `public` or `pg_temp` can stand in for a table
 * or built-in. They answer only about the caller (`auth.uid()`), never about another user, and
 * only signed-in callers may run them.
 */

/** `revoke all` from every API role, then `grant execute` only to the roles listed. */
export const executeGrants = (signature: string, to: string[]) =>
  [
    `revoke all on function ${signature} from public, anon, authenticated;`,
    ...(to.length ? [`grant execute on function ${signature} to ${to.join(', ')};`] : []),
  ].join('\n');

/** Trigger functions are never called directly: nobody gets `execute` (no API role on own servers). */
export const noExecute = (signature: string, supabase: boolean) =>
  supabase
    ? executeGrants(signature, [])
    : `revoke all on function ${signature} from public;`;

export const HAS_ROLE = `create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null,
  primary key (user_id, role)
);
alter table public.user_roles enable row level security;
drop policy if exists "user_roles_read_own" on public.user_roles;
create policy "user_roles_read_own" on public.user_roles
  for select to authenticated using (user_id = auth.uid());
grant select on public.user_roles to authenticated;

-- Roles are granted with the service role (server side), never by the user themselves.
create or replace function public.has_role(r text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = r)
$$;
${executeGrants('public.has_role(text)', ['authenticated'])}`;

export const tenantSql = (tenantTable: string) => `create table if not exists public.tenant_members (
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
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tenant_members where tenant_id = t and user_id = auth.uid())
$$;
${executeGrants('public.is_member(uuid)', ['authenticated'])}`;
