import { PGTAP_SHIM } from './test-shims';

/*
 * C2-D privilege audit (tests only): one query listing every privilege in `public` that an API
 * role should not hold after a Go Ship migration, on a database with Supabase's default
 * privileges. An empty result is the pass. The pgTAP stand-in's own functions are left out.
 */

const SHIM_FUNCTIONS = [...PGTAP_SHIM.matchAll(/create or replace function (\w+)\(/g)].map(
  (m) => `'${m[1]}'`,
);

/** Tables the API never reads or writes; helper tables it only reads (own rows, by RLS). */
const NO_ACCESS = `('idempotency_keys', 'goship_revisions')`;
const READ_ONLY = `('user_roles', 'tenant_members')`;

export const PRIVILEGE_AUDIT_SQL = `
with tables as (
  select c.oid, c.relname as t from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
), roles(r) as (values ('anon'), ('authenticated')),
fns as (
  select p.oid, p.proname, p.prosecdef, p.proconfig, p.prorettype,
    coalesce(p.proacl, acldefault('f', p.proowner)) as acl
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname not in (${SHIM_FUNCTIONS.join(', ')})
    -- Extension functions (btree_gist) are the extension's, not the migration's.
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
)
select r.r || ' may ' || lower(x.p) || ' ' || t.t as problem
from tables t cross join roles r
cross join (values ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) x(p)
where has_table_privilege(r.r, t.oid, x.p)
union all
select 'anon may write ' || t.t from tables t
where has_any_column_privilege('anon', t.oid, 'INSERT')
   or has_any_column_privilege('anon', t.oid, 'UPDATE')
   or has_table_privilege('anon', t.oid, 'DELETE')
union all
select r.r || ' may touch ' || t.t from tables t cross join roles r
where t.t in ${NO_ACCESS} and has_any_column_privilege(r.r, t.oid, 'SELECT, INSERT, UPDATE')
union all
select r.r || ' may change ' || t.t from tables t cross join roles r
where t.t in ${READ_ONLY} and (has_any_column_privilege(r.r, t.oid, 'INSERT, UPDATE')
   or has_table_privilege(r.r, t.oid, 'DELETE'))
union all
select 'anon may read ' || t.t from tables t
where t.t in ${READ_ONLY} and has_any_column_privilege('anon', t.oid, 'SELECT')
union all
select 'everyone may run ' || f.proname from fns f
where exists (select 1 from aclexplode(f.acl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')
union all
select r.r || ' may run trigger function ' || f.proname from fns f cross join roles r
where f.prorettype = 'trigger'::regtype and has_function_privilege(r.r, f.oid, 'EXECUTE')
union all
select 'security definer without an empty search_path: ' || f.proname from fns f
where f.prosecdef and not coalesce(f.proconfig @> array['search_path=""'], false)
union all
select r.r || ' may use sequence ' || c.relname from pg_class c cross join roles r
where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
  and has_sequence_privilege(r.r, c.oid, 'USAGE, UPDATE')
order by 1`;

/**
 * The hardening lines a database migrated before C2-D lacks: an older migration is the current
 * one without them (what an existing project still has until its next delta).
 */
export const preC2D = (migration: string) =>
  migration
    .replace(/^revoke truncate, references, trigger on .*$/gm, '')
    .replace(/^revoke all on public\.(user_roles|tenant_members|idempotency_keys) .*$/gm, '')
    .replace(
      /(revoke insert, update on public\.\S+ from) anon, authenticated;/g,
      '$1 authenticated;',
    );
