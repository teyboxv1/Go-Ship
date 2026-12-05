import type { BackendContractContent } from '@go-ship/schemas';
import { snake } from '../names';
import { tenantEntity } from '../access/tenant-path';
import type { BackendFile } from '.';
import { accessSql } from './rls';
import { compileRpcs } from './rpc';
import { lit } from './sql';

/*
 * Security update for databases built from an earlier revision (C0 release fix). The migration
 * re-creates what the current revision has, but never removes what it no longer has: a deployed
 * b5.4 database keeps `confirm_appointment` and `stores_delete_authenticated`. This file removes
 * exactly the objects Go Ship's recorded revisions named and the current one does not emit:
 * - policies with Go Ship's names (`<table>_<action>_<role>`, `<table>_read`, `<table>_manage`)
 *   on tables a recorded revision created;
 * - `security definer` functions of recorded `rpc` operations, with Go Ship's signature
 *   (`payload jsonb, idempotency_key text`);
 * - execute rights on role / tenant helpers the current revision no longer uses.
 * Anything else on those tables (a policy with another name, another overload) is not Go Ship's:
 * it is reported, never dropped. Go Ship never applies this file; the user does, after staging.
 */

type C = BackendContractContent;

const ACTIONS = ['read', 'create', 'update', 'delete'];
const PG_ROLES = ['authenticated', 'anon'];
const RPC_ARGS = 'payload jsonb, idempotency_key text';

export interface SecurityUpdatePlan {
  /** Recorded revisions this update covers (the earlier Supabase revisions). */
  fromRevisions: number[];
  /** Go Ship tables of any revision (where a policy name is Go Ship's to manage). */
  tables: string[];
  /** Policies to drop: [table, policy name]. */
  policies: Array<[string, string]>;
  /** Functions to drop (Go Ship's signature only). */
  functions: string[];
  /** Helpers kept in the database but no longer used: execute is revoked. */
  helpers: string[];
  /** Tables of earlier revisions the current one no longer has: writes are revoked. */
  dropped: string[];
}

/** Policy names the current migration creates, per table. */
function emittedPolicies(c: C): Set<string> {
  const out = new Set<string>();
  for (const m of accessSql(c).matchAll(/create policy "([^"]+)" on public\."?([a-z0-9_]+)"?/g))
    out.add(`${m[2]}|${m[1]}`);
  return out;
}

const legacyNames = (table: string) => [
  `${table}_read`,
  `${table}_manage`,
  ...ACTIONS.flatMap((a) => PG_ROLES.map((r) => `${table}_${a}_${r}`)),
];

const usesHasRole = (c: C) => c.roles.length > 0 || !!tenantEntity(c);

export function securityUpdatePlan(
  current: C,
  previous: Array<C & { revision?: number }>,
): SecurityUpdatePlan | null {
  const earlier = previous.filter((p) => p.target === 'supabase');
  if (current.target !== 'supabase' || !earlier.length) return null;
  const tables = [...new Set([...earlier, current].flatMap((x) => x.entities.map((e) => e.table)))];
  const now = emittedPolicies(current);
  const policies = tables.flatMap((t) =>
    legacyNames(t)
      .filter((n) => !now.has(`${t}|${n}`))
      .map((n): [string, string] => [t, n]),
  );
  const rpcsNow = new Set(compileRpcs(current).map((r) => r.name));
  const functions = [
    ...new Set(
      earlier.flatMap((p) =>
        p.operations.filter((o) => o.transport === 'rpc').map((o) => snake(o.id)),
      ),
    ),
  ].filter((n) => !rpcsNow.has(n));
  const helpers = [
    ...(earlier.some(usesHasRole) && !usesHasRole(current) ? ['public.has_role(text)'] : []),
    ...(earlier.some((p) => tenantEntity(p)) && !tenantEntity(current)
      ? ['public.is_member(uuid)']
      : []),
  ];
  const currentTables = new Set(current.entities.map((e) => e.table));
  return {
    fromRevisions: earlier.map((p, i) => p.revision ?? i + 1),
    tables,
    policies,
    functions,
    helpers,
    dropped: tables.filter((t) => !currentTables.has(t)),
  };
}

const values = (rows: string[][]) =>
  rows.length
    ? rows.map((r) => `(${r.map(lit).join(', ')})`).join(', ')
    : `(null::text, null::text)`;

/** SQL that lists (or drops) the Go Ship policies of the plan that exist in this database. */
const policyRows = (p: SecurityUpdatePlan) =>
  `select pol.schemaname, pol.tablename, pol.policyname, pol.cmd, pol.roles, pol.qual, pol.with_check
     from pg_policies pol
     join (values ${values(p.policies)}) as gs(tablename, policyname)
       on gs.tablename = pol.tablename and gs.policyname = pol.policyname
    where pol.schemaname = 'public'`;

const functionRows = (p: SecurityUpdatePlan) =>
  `select p.oid::regprocedure as signature, p.proname, pg_get_function_identity_arguments(p.oid) as args,
          p.prosecdef as security_definer, pg_get_functiondef(p.oid) as definition
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (${p.functions.length ? p.functions.map(lit).join(', ') : 'null'})`;

/** Policies on Go Ship's tables that Go Ship did not name: never dropped, always reported. */
const foreignPolicies = (p: SecurityUpdatePlan) =>
  `select pol.tablename, pol.policyname, pol.cmd, pol.roles, pol.qual
     from pg_policies pol
    where pol.schemaname = 'public'
      and pol.tablename in (${p.tables.map(lit).join(', ')})
      and pol.policyname not in (${p.tables.flatMap(legacyNames).map(lit).join(', ')})`;

function updateSql(p: SecurityUpdatePlan, revision: number): string {
  const revoke = (sig: string) =>
    `  if to_regprocedure(${lit(sig)}) is not null then\n    execute 'revoke all on function ${sig} from public, anon, authenticated';\n  end if;`;
  const closeTable = (t: string) =>
    `  if to_regclass(${lit(`public.${t}`)}) is not null then\n    execute format('revoke insert, update, delete on public.%I from anon, authenticated', ${lit(t)});\n  end if;`;
  return `-- Go Ship security update for revision ${revision}: removes access that earlier revisions
-- (${p.fromRevisions.map((r) => `r${r}`).join(', ')}) generated and this revision no longer has.
-- Run AFTER this revision's backend_contract migration, on staging first (see the pack's
-- "Security update" section). Go Ship never applies it to your database.
-- It drops only objects Go Ship named; anything else is reported as a warning, never dropped.

do $$
declare r record;
begin
  -- 1. Policies earlier revisions created that this revision does not (old staff and delete rules).
  for r in ${policyRows(p).replace(/\n/g, '\n  ')}
  loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    raise notice 'Go Ship security update: dropped policy % on %', r.policyname, r.tablename;
  end loop;

  -- 2. Database functions of operations this revision no longer generates (held or removed).
  for r in select p.oid::regprocedure as signature
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
              and p.proname in (${p.functions.length ? p.functions.map(lit).join(', ') : 'null'})
              and pg_get_function_identity_arguments(p.oid) = ${lit(RPC_ARGS)}
  loop
    execute format('drop function %s', r.signature);
    raise notice 'Go Ship security update: dropped function %', r.signature;
  end loop;

  -- 3. Helpers this revision no longer uses: nobody may run them.
${p.helpers.map(revoke).join('\n') || '  null;'}

  -- 4. Tables earlier revisions had and this one does not: no direct writes.
${p.dropped.map(closeTable).join('\n') || '  null;'}

  -- 5. Not Go Ship's: reported for you to review, never dropped.
  for r in ${foreignPolicies(p).replace(/\n/g, '\n  ')}
  loop
    raise warning 'Go Ship security update: policy % on % was not created by Go Ship; it still applies (OR-ed with Go Ship''s). Review it.', r.policyname, r.tablename;
  end loop;
  for r in select p.oid::regprocedure as signature
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
              and p.proname in (${p.functions.length ? p.functions.map(lit).join(', ') : 'null'})
              and pg_get_function_identity_arguments(p.oid) <> ${lit(RPC_ARGS)}
  loop
    raise warning 'Go Ship security update: function % has a name Go Ship used but another signature; it was left in place. Review it.', r.signature;
  end loop;
end $$;
`;
}

function preflightSql(p: SecurityUpdatePlan, revision: number): string {
  return `-- Go Ship security update r${revision}: PREFLIGHT (read-only). Run on staging and production
-- BEFORE the update and keep the output: it is the record of what will be removed (with the full
-- definitions, for recovery) and of what Go Ship will leave for you to review.

-- A. Policies the update will drop.
${policyRows(p)};

-- B. Functions the update will drop (only rows with args = '${RPC_ARGS}'), with definitions.
${functionRows(p)};

-- C. Execute rights on those functions today (who can call them).
select p.oid::regprocedure as signature, a.grantee::regrole as grantee, a.privilege_type
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
       aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
 where n.nspname = 'public'
   and p.proname in (${[...p.functions, 'has_role', 'is_member'].map(lit).join(', ')});

-- D. Review: policies on Go Ship tables that Go Ship did not create (the update keeps them).
${foreignPolicies(p)};
`;
}

function verifySql(p: SecurityUpdatePlan, revision: number): string {
  return `-- Go Ship security update r${revision}: VERIFY (read-only). Run AFTER the update; it fails
-- if any access the update removes is still there.
do $$
declare n int;
begin
  select count(*) into n from (${policyRows(p).replace(/\n/g, ' ')}) x;
  if n > 0 then raise exception 'Go Ship security update: % old policies are still present', n; end if;
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public'
     and p.proname in (${p.functions.length ? p.functions.map(lit).join(', ') : 'null'})
     and pg_get_function_identity_arguments(p.oid) = ${lit(RPC_ARGS)};
  if n > 0 then raise exception 'Go Ship security update: % old functions are still present', n; end if;
  raise notice 'Go Ship security update r${revision}: verified';
end $$;
`;
}

/** The update, its preflight and its check — or nothing when no earlier Supabase revision exists. */
export function securityUpdateFiles(
  current: C,
  previous: Array<C & { revision?: number }>,
  revision: number,
): { plan: SecurityUpdatePlan; files: BackendFile[] } | null {
  const plan = securityUpdatePlan(current, previous);
  if (!plan) return null;
  const pad = String(revision).padStart(4, '0');
  return {
    plan,
    files: [
      {
        path: `supabase/migrations/${pad}_backend_contract_security.sql`,
        content: updateSql(plan, revision),
      },
      { path: `goship/security/r${revision}-preflight.sql`, content: preflightSql(plan, revision) },
      { path: `goship/security/r${revision}-verify.sql`, content: verifySql(plan, revision) },
    ],
  };
}
