import type { securityPlan } from './delta';
import { fingerprint, header } from './ledger';
import type { Step } from './steps';
import { contained, type ChainContext, type Rev } from './types';
import { COMPILED_CONTRACT_MODEL, preflightPath, rollbackPath } from './versions';

/* The provenance header of every forward file: what it migrates, from which state, and how it checks itself. */

export function provenance(
  ctx: ChainContext,
  from: Rev | null,
  to: Rev,
  steps: Step[],
  plan: ReturnType<typeof securityPlan>,
) {
  const security = !contained(to.contract)
    ? [
        `none: r${to.revision} was compiled before C0 containment, so its access is never applied; the next delta applies contained access and removes the old`,
      ]
    : plan
      ? [
          ...plan.policies.map(([t, n]) => `policy ${n} on ${t} dropped if present`),
          ...plan.functions.map(
            (f) => `function ${f}(${'payload jsonb, idempotency_key text'}) dropped if present`,
          ),
          ...plan.helpers.map((h) => `execute on ${h} revoked`),
          'every policy, column grant, helper and function of this revision re-applied (create or replace)',
        ]
      : ctx.sql.stack === 'supabase'
        ? ['every policy, column grant, helper and function of this revision applied']
        : [
            `authorization is the runtime's server/contract.json of r${to.revision}; it refuses to serve unless the ledger is at r${to.revision}`,
          ];
  return header([
    from
      ? `Migration delta r${from.revision} → r${to.revision} (${ctx.sql.stack}).`
      : `Baseline r${to.revision} (${ctx.sql.stack}): installs a new database.`,
    `Contract compiler ${to.contract.compilerVersion}, contract version ${COMPILED_CONTRACT_MODEL}, structure fingerprint ${fingerprint(to.contract)}.`,
    from
      ? `Supported source state: the Go Ship ledger at r${from.revision} with fingerprint ${fingerprint(from.contract)}. No ledger: adopt the database first (goship/adopt). Already at r${to.revision} or later: does nothing.`
      : 'Supported source state: an empty database (no Go Ship tables, empty ledger). Ledger already at this revision or later: does nothing.',
    ...(from
      ? [`Preconditions: ${preflightPath(to.revision)} (read-only) reports 0 for every check.`]
      : []),
    'Schema changes:',
    ...(from
      ? steps.length
        ? steps.map((s) => `  - ${s.label}`)
        : ['  - none']
      : ['  - every table of this revision']),
    'Security changes:',
    ...security.map((s) => `  - ${s}`),
    `Held operations (not generated, nothing grants them): ${to.held.length ? to.held.join(', ') : 'none'}.`,
    'Post-migration checks (in this file): every column of this revision with its type and nullability; removed access is gone; the ledger records this revision.',
    ...(from
      ? [`Rollback: ${rollbackPath(to.revision)} (see goship/recovery/r${to.revision}.md).`]
      : []),
    'Run each file in one transaction (supabase db push, psql -1, Laravel migrations do).',
  ]);
}
