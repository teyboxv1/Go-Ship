import { securityPlan } from './delta';
import { schemaDiff } from './schema-diff';
import type { ChainContext, Rev } from './types';
import { preflightPath, rollbackPath } from './versions';

/*
 * Recovery notes of one delta (D2): what the rollback undoes, what it keeps and why, the security
 * changes that must stay applied, and what only an operator can do.
 */
export function recoveryMd(ctx: ChainContext, from: Rev, to: Rev): string {
  const { steps } = schemaDiff(from.contract, to.contract, ctx.sql.identity);
  const plan = securityPlan(ctx, to);
  const k = to.revision;
  const p = from.revision;
  const reversible = steps.filter((s) => s.rollback);
  const kept = steps.filter((s) => !s.rollback);
  const ownServer = ctx.sql.stack !== 'supabase';
  const security = plan
    ? [
        ...plan.policies.map(([t, n]) => `Policy \`${n}\` on \`${t}\` removed (if it was there).`),
        ...plan.functions.map((f) => `Function \`${f}\` removed (if it was there).`),
        ...plan.helpers.map((h) => `Nobody may run \`${h}\`.`),
        `Every policy, column grant and function is r${k}'s.`,
      ]
    : ownServer
      ? [`Authorization is the r${k} runtime contract (\`contract.json\`).`]
      : [`Every policy, column grant and function is r${k}'s.`];
  return [
    `# Recovery: r${p} → r${k} (${ctx.sql.stack})`,
    '',
    '## Before',
    '- Back up the database (Supabase: Database → Backups / point-in-time recovery; Postgres: `pg_dump`).',
    `- Run \`${preflightPath(k)}\` (read-only) on staging, then production: every check must be 0.`,
    `- Held operations stay held: ${to.held.length ? to.held.join(', ') : 'none'}.`,
    '',
    '## If the delta fails',
    `It runs in one transaction: nothing changed and the ledger is still at r${p}. Fix what the error names (the preflight shows the rows), then run it again. Do not edit the file.`,
    '',
    `## Rolling back (\`${rollbackPath(k)}\`${ctx.sql.stack === 'laravel' ? '; `php artisan migrate:rollback` runs it' : ''})`,
    'Undone by the rollback:',
    ...(reversible.length ? reversible.map((s) => `- ${s.label}`) : ['- nothing structural']),
    '',
    'Kept by the rollback (not reversible without losing data or breaking rows written since):',
    ...(kept.length ? kept.map((s) => `- ${s.label} — ${s.kept ?? 'kept'}`) : ['- nothing']),
    '',
    'Security changes that must stay applied (the rollback never restores them):',
    ...security.map((x) => `- ${x}`),
    ...(ownServer
      ? [
          '',
          `After a rollback, deploy the server code of r${p}: the runtime refuses to serve (503) while the ledger and its \`contract.json\` disagree.`,
        ]
      : [
          '',
          "The removed objects' definitions are in the preflight output, for your records only: re-creating them would re-open the access they gave.",
        ]),
    '',
    '## Full revert',
    'Only by restoring the backup taken before the delta. The normal path is to roll forward with a fixed revision.',
    '',
    '## Operator actions',
    '- Tables and columns the delta added stay after a rollback. Drop them by hand only if you must, after a backup.',
    '- A database changed by hand outside these files is not supported: the ledger and the structure disagree. Reconcile by hand, or restore.',
    '',
  ].join('\n');
}
