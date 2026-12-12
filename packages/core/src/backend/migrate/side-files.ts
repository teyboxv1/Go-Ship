import { invariantRollbackSql, keptOnRollback } from '../compile/invariants';
import { preconditionsKept } from '../compile/preconditions';
import { removedObjectsSql } from '../compile/security-update';
import { lit } from '../compile/sql';
import { securityPlan } from './delta';
import { fingerprint, header, run } from './ledger';
import { schemaDiff } from './schema-diff';
import { expectedColumns, structureMatchSql } from './structure-sql';
import type { ChainContext, Rev } from './types';
import { LEGACY_PATTERNS } from './versions';

/*
 * The read-only and recovery files of the ordered path: the preflight of a delta, the installed-
 * state inspection, and the rollback (D2: it never restores access a revision removed).
 */

const LEDGER_NOTICE = `do $$
declare r record;
begin
  if to_regclass('public.goship_revisions') is null then
    raise notice 'Go Ship: no ledger. This database was built before migration deltas (or is empty): run goship/preflight/installed.sql, then adopt.';
    return;
  end if;
  for r in execute 'select revision, kind, compiler, fingerprint, applied_at from public.goship_revisions order by revision' loop
    raise notice 'Go Ship ledger: r% % (compiler %, fingerprint %) at %', r.revision, r.kind, r.compiler, r.fingerprint, r.applied_at;
  end loop;
end $$;`;

export function preflightSql(ctx: ChainContext, from: Rev, to: Rev): string {
  const { steps } = schemaDiff(from.contract, to.contract, ctx.sql.identity);
  const checks = steps.filter((s) => s.preflight);
  const plan = securityPlan(ctx, to);
  return `${header([
    `PREFLIGHT r${from.revision} → r${to.revision} (${ctx.sql.stack}), read-only. Run it on staging, then production, BEFORE the delta, on a database at r${from.revision}, and keep the output.`,
    'Every row of the check table must show found = 0 (a new table that already exists must have exactly the columns of this revision; the delta checks it).',
    'The delta stops by itself if data does not allow a step; this file tells you before anything runs.',
  ])}
begin transaction read only;

${LEDGER_NOTICE}

-- Checks against the data (found must be 0).
${checks.length ? `${checks.map((s) => `select ${lit(s.label)} as check, (${s.preflight}) as found`).join('\nunion all\n')};` : "select 'no data checks for this delta' as check, 0 as found;"}
${plan ? `\n-- Access this delta removes (Supabase), with definitions for your records.\n${removedObjectsSql(plan)}` : ''}
rollback;
`;
}

export function installedSql(ctx: ChainContext, chain: Rev[]): string {
  const rec =
    ctx.sql.stack === 'supabase'
      ? {
          table: 'supabase_migrations.schema_migrations',
          col: 'name',
          expr: "version || ' ' || coalesce(name, '')",
          extra: " or version like '20000101%'",
        }
      : ctx.sql.stack === 'laravel'
        ? { table: 'public.migrations', col: 'migration', expr: 'migration', extra: '' }
        : null;
  const query = rec
    ? `select ${rec.expr} as m from ${rec.table} where ${LEGACY_PATTERNS.map((p) => `${rec.col} like '${p}'`).join(' or ')}${rec.extra} order by 1`
    : '';
  return `${header([
    `INSTALLED STATE (${ctx.sql.stack}), read-only. Tells which Go Ship revision this database is at; changes nothing.`,
    '1. The ledger (databases migrated by Go Ship deltas) — if present, it is the answer.',
    "2. The migration tool's records of Go Ship files, legacy names included (NNNN_backend_contract,",
    '   NNNN_backend_contract_security = the C0 security update, go_ship_backend_contract_NNNN).',
    '3. For every recorded revision: columns missing or different in this database. A revision with',
    '   0 missing and 0 different matches; adopt the oldest match (goship/adopt/r<N>.sql).',
    'If no revision matches, do not adopt: the database needs manual reconciliation (see goship/recovery).',
    `Fingerprints: ${chain.map((r) => `r${r.revision} ${fingerprint(r.contract)}`).join(', ')}.`,
  ])}
begin transaction read only;

${LEDGER_NOTICE}
${
  rec
    ? `
do $$
declare r record;
begin
  if to_regclass(${lit(rec.table)}) is null then
    raise notice 'Go Ship: no migration records table (${rec.table}).';
    return;
  end if;
  for r in execute ${lit(query)} loop
    raise notice 'Go Ship file recorded as applied: %', r.m;
  end loop;
end $$;`
    : '\n-- The TypeScript stack has no migration records table: the ledger and the columns below decide.'
}

-- Columns of each recorded revision missing or different here.
${structureMatchSql(chain.map((r) => ({ revision: r.revision, cols: expectedColumns(r.contract, ctx.sql.identity) })))}

rollback;
`;
}

export function rollbackSql(ctx: ChainContext, from: Rev, to: Rev): string {
  const { steps } = schemaDiff(from.contract, to.contract, ctx.sql.identity);
  // C3-B: the rule artifacts this revision added go first (they may sit on columns undone below).
  const rules = invariantRollbackSql(from.contract, to.contract);
  // C3-C1: capacity and derived triggers stay (plan §9.3): a rollback never re-opens overselling.
  const kept = keptOnRollback(from.contract, to.contract);
  // C3-C2: precondition guards stay too (their functions are never dropped by a rollback).
  const guards = preconditionsKept(from.contract, to.contract);
  const undo = [
    ...rules,
    ...steps
      .filter((s) => s.rollback)
      .map((s) => s.rollback!)
      .reverse(),
  ];
  const k = to.revision;
  return `${header([
    `ROLLBACK r${k} → r${from.revision} (${ctx.sql.stack}). Runs only when the ledger is at r${k} (installed by its delta).`,
    'It removes the reversible structure the delta added (rules, uniques, indexes, a required flag, a default)',
    ...(rules.length
      ? [
          'and the goship:INV-n constraints, indexes and triggers of typed rules this revision added,',
        ]
      : []),
    `and moves the ledger back to r${from.revision}. It NEVER re-creates a policy, grant, function or helper:`,
    `the database keeps r${k}'s access, which removed vulnerable access on purpose. Tables and columns`,
    `the delta added stay (they hold data). Read goship/recovery/r${k}.md before running it.`,
    ...(kept.length
      ? [
          `It KEEPS the capacity and derived-value protection r${k} added (${kept.join(', ')}):`,
          'rolling back never re-opens overselling or a forged server value.',
        ]
      : []),
    ...(guards.length
      ? [
          `It KEEPS the precondition guards r${k} added (${guards.join(', ')}): the functions they`,
          'guard stay, so a rollback never opens a direct write that skips their checks.',
        ]
      : []),
  ])}

do $goship$
declare
  cur integer;
  how text;
begin
  if to_regclass('public.goship_revisions') is null then
    raise exception 'Go Ship rollback r${k}: this database has no Go Ship ledger; nothing to roll back.';
  end if;
  select max(revision) into cur from public.goship_revisions;
  if cur is distinct from ${k} then
    raise exception 'Go Ship rollback r${k}: the database is at r%; this rollback runs only at r${k}.', cur;
  end if;
  select kind into how from public.goship_revisions where revision = ${k};
  if how <> 'delta' then
    raise exception 'Go Ship rollback r${k}: r${k} was installed as %, not by its delta; there is no earlier revision in this database to return to.', how;
  end if;
${undo.length ? run(undo.join('\n')) : '  -- Nothing structural to undo.'}
  delete from public.goship_revisions where revision = ${k};
  raise notice 'Go Ship: rolled back r${k} to r${from.revision} (access of r${k} kept).';${kept.length ? `\n  raise notice ${lit(`Go Ship: kept on purpose: ${kept.join(', ')}.`)};` : ''}
end $goship$;
`;
}
