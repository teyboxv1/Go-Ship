/**
 * Verification only — never shipped to users. On a plain Postgres (CI, PGlite) these stand in
 * for what Supabase already has: the `auth` schema with `auth.uid()`, and the `anon` /
 * `authenticated` / `service_role` roles. `auth.uid()` reads the JWT claim exactly like Supabase.
 */
export const POSTGRES_TEST_SHIM = `
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text, raw_user_meta_data jsonb not null default '{}'::jsonb);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant select on auth.users to authenticated;
-- C2-D: Supabase's default privileges (the API roles get ALL on new objects in public), so every
-- database test runs against what a real project grants unless the migration takes it back.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

/**
 * The subset of pgTAP that Go Ship's compiled tests use, for engines without the extension
 * (PGlite). Same names, arguments and TAP output, so the same test file runs on both. Results
 * live in a table writable by the test roles because tests switch roles mid-file.
 */
export const PGTAP_SHIM = `
create schema if not exists tap;
create table if not exists tap.results (n serial primary key, ok boolean not null, line text not null);
create table if not exists tap.planned (n integer not null);
grant usage on schema tap to public;
grant all on tap.results to public;
grant all on tap.planned to public;
grant usage on sequence tap.results_n_seq to public;

create or replace function plan(n integer) returns text language plpgsql as $$
begin
  delete from tap.results; delete from tap.planned; insert into tap.planned values (n);
  perform setval('tap.results_n_seq', 1, false);
  return '1..' || n;
end $$;

create or replace function ok(pass boolean, description text) returns text
language plpgsql security definer set search_path = tap, public as $$
declare k integer; msg text;
begin
  insert into tap.results (ok, line) values (coalesce(pass, false), '') returning n into k;
  msg := case when coalesce(pass, false) then 'ok ' else 'not ok ' end || k || ' - ' || description;
  update tap.results set line = msg where n = k;
  return msg;
end $$;

create or replace function is(have anyelement, want anyelement, description text) returns text
language plpgsql as $$
begin
  return ok(have is not distinct from want, description || case when have is distinct from want
    then ' (have ' || coalesce(have::text, 'NULL') || ', want ' || coalesce(want::text, 'NULL') || ')' else '' end);
end $$;

create or replace function throws_ok(code text, errcode text, errmsg text, description text) returns text
language plpgsql as $$
begin
  execute code;
  return ok(false, description || ' (no error raised)');
exception when others then
  return ok(sqlstate = errcode, description || case when sqlstate <> errcode then ' (got ' || sqlstate || ': ' || sqlerrm || ')' else '' end);
end $$;

create or replace function lives_ok(code text, description text) returns text
language plpgsql as $$
begin
  execute code;
  return ok(true, description);
exception when others then
  return ok(false, description || ' (' || sqlstate || ': ' || sqlerrm || ')');
end $$;

create or replace function has_table(sch name, tbl name, description text) returns text language sql as $$
  select ok(exists (select 1 from pg_tables where schemaname = sch and tablename = tbl), description)
$$;

create or replace function col_is_pk(sch name, tbl name, col name, description text) returns text language sql as $$
  select ok(exists (
    select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
    where i.indisprimary and i.indrelid = (quote_ident(sch) || '.' || quote_ident(tbl))::regclass
      and a.attname = col and array_length(i.indkey::int2[], 1) = 1), description)
$$;

create or replace function has_function(sch name, fn name, args name[], description text) returns text language sql as $$
  select ok(exists (
    select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = sch and p.proname = fn
      and array(select format_type(t, null) from unnest(p.proargtypes) t)::name[] = args), description)
$$;

-- Failed assertions, plus a line when the number run differs from the plan (like pgTAP).
create or replace function finish() returns setof text language sql as $$
  select line from tap.results where not ok
  union all
  select 'not ok - planned ' || p.n || ' tests but ran ' || (select count(*) from tap.results)
  from tap.planned p where p.n <> (select count(*) from tap.results)
$$;
`;
