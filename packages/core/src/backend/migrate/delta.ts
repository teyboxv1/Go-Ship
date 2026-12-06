import { extensionsSql } from '../compile/sql';
import { securityDropSql, securityUpdatePlan, securityVerifySql } from '../compile/security-update';
import {
  ADOPT_FIRST,
  fingerprint,
  header,
  ledgerSql,
  legacyTablesExist,
  recordSql,
  run,
} from './ledger';
import { provenance } from './provenance';
import { COMPILED_CONTRACT_MODEL } from './versions';
import { schemaDiff } from './schema-diff';
import { assertStructureSql, expectedColumns } from './structure-sql';
import { contained, type ChainContext, type Rev } from './types';

/*
 * The forward files of the ordered path: the delta into a revision, the baseline of the newest
 * revision, and the adoption of a database built before C. Each decides from the ledger, inside
 * the database, whether it runs, does nothing, or stops — never from a guess.
 */

const DECLARE = 'declare\n  cur integer;\n  fp text;\n  r record;\n  n int;\nbegin';

const row = (x: Rev, kind: 'baseline' | 'delta' | 'adopted') =>
  recordSql({
    revision: x.revision,
    kind,
    compiler: x.contract.compilerVersion,
    contractVersion: COMPILED_CONTRACT_MODEL,
    fingerprint: fingerprint(x.contract),
  });

/** Supabase access objects earlier revisions named and this one does not emit. */
export function securityPlan(ctx: ChainContext, to: Rev, ownersUpTo = to.revision) {
  if (ctx.sql.stack !== 'supabase' || !contained(to.contract)) return null;
  const owners = ctx.owners.filter((o) => o.revision <= ownersUpTo && o.revision !== to.revision);
  return securityUpdatePlan(to.contract, owners);
}

/** The checks run at the end of every forward file (inside its block). */
function postChecks(
  ctx: ChainContext,
  to: Rev,
  plan: ReturnType<typeof securityPlan>,
  label: string,
) {
  return [
    assertStructureSql(expectedColumns(to.contract, ctx.sql.identity), label),
    ...(plan ? [securityVerifySql(plan)] : []),
  ].join('\n');
}

export function deltaSql(ctx: ChainContext, from: Rev, to: Rev): string {
  const { steps } = schemaDiff(from.contract, to.contract, ctx.sql.identity);
  const plan = securityPlan(ctx, to);
  const k = to.revision;
  const body = [
    extensionsSql(to.contract),
    ...steps.map((s) => s.sql).filter(Boolean),
    contained(to.contract) ? ctx.sql.full(to.contract) : ctx.sql.structure(to.contract),
    ...(plan ? [securityDropSql(plan)] : []),
  ]
    .filter(Boolean)
    .join('\n\n');
  return `${provenance(ctx, from, to, steps, plan)}

${ledgerSql(ctx.sql.stack)}

do $goship$
${DECLARE}
  select max(revision) into cur from public.goship_revisions;
  if cur is null then
    if ${legacyTablesExist(ctx.tables)} then
      raise exception '${ADOPT_FIRST(k)}';
    end if;
    raise notice 'Go Ship r${k}: new database; the baseline installs it.';
    return;
  end if;
  if cur >= ${k} then
    raise notice 'Go Ship r${k}: already applied (the database is at r%).', cur;
    return;
  end if;
  if cur <> ${from.revision} then
    raise exception 'Go Ship r${k}: the database is at r%, and this delta needs r${from.revision}. Apply the revisions in order (no skipping).', cur;
  end if;
  select fingerprint into fp from public.goship_revisions where revision = ${from.revision};
  if fp <> '${fingerprint(from.contract)}' then
    raise exception 'Go Ship r${k}: the database at r${from.revision} has another structure (fingerprint % instead of ${fingerprint(from.contract)}); it was not built from this contract history.', fp;
  end if;
${run(body)}
${postChecks(ctx, to, plan, `Go Ship r${k} post-check`)}
  ${row(to, 'delta')}
  raise notice 'Go Ship: database migrated from r${from.revision} to r${k}.';
end $goship$;
`;
}

export function baselineSql(ctx: ChainContext, to: Rev): string {
  const k = to.revision;
  return `${provenance(ctx, null, to, [], null)}

${ledgerSql(ctx.sql.stack)}

do $goship$
${DECLARE}
  select max(revision) into cur from public.goship_revisions;
  if cur >= ${k} then
    raise notice 'Go Ship r${k} baseline: not needed (the database is at r%).', cur;
    return;
  end if;
  if cur is not null then
    raise exception 'Go Ship r${k} baseline: the database is at r%; the deltas up to r${k} must run first.', cur;
  end if;
  if ${legacyTablesExist(ctx.tables)} then
    raise exception '${ADOPT_FIRST(k)}';
  end if;
${run(ctx.sql.full(to.contract))}
${postChecks(ctx, to, null, `Go Ship r${k} post-check`)}
  ${row(to, 'baseline')}
  raise notice 'Go Ship: new database installed at r${k}.';
end $goship$;
`;
}

/** Adopt a database built before C whose tables match `to`; then apply its access (and cleanup). */
export function adoptSql(ctx: ChainContext, to: Rev): string {
  const k = to.revision;
  const plan = securityPlan(ctx, to, Number.MAX_SAFE_INTEGER);
  return `${header([
    `Adopt r${k} (${ctx.sql.stack}): for a database built before Go Ship migration deltas (no ledger).`,
    `Run it ONCE, only if goship/preflight/installed.sql shows r${k} with 0 missing and 0 different columns. When several revisions match, adopt the oldest: the deltas after it are safe to run.`,
    'It checks every column, re-applies this revision (create if missing; nothing is dropped except',
    'access objects Go Ship named and this revision does not have) and records it in the ledger.',
    ...(contained(to.contract)
      ? []
      : [
          `r${k} was compiled before C0 containment: its access is NOT applied; the database keeps the access it has until the next delta (in this pack) replaces it. Apply them together.`,
        ]),
    `Fingerprint ${fingerprint(to.contract)}. Held operations: ${to.held.length ? to.held.join(', ') : 'none'}.`,
  ])}

${ledgerSql(ctx.sql.stack)}

do $goship$
${DECLARE}
  select max(revision) into cur from public.goship_revisions;
  if cur is not null then
    raise exception 'Go Ship adopt r${k}: the database already has a Go Ship ledger (at r%); adoption is only for databases built before migration deltas.', cur;
  end if;
${assertStructureSql(expectedColumns(to.contract, ctx.sql.identity), `Go Ship adopt r${k}: the database does not match r${k}`)}
${run([contained(to.contract) ? ctx.sql.full(to.contract) : ctx.sql.structure(to.contract), ...(plan ? [securityDropSql(plan)] : [])].join('\n\n'))}
${postChecks(ctx, to, plan, `Go Ship adopt r${k} post-check`)}
  ${row(to, 'adopted')}
  raise notice 'Go Ship: database adopted at r${k}.';
end $goship$;
`;
}
