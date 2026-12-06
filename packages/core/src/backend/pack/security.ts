import type { BackendContractContent } from '@go-ship/schemas';
import { securityUpdatePlan, type SecurityUpdatePlan } from '../compile/security-update';
import { INSTALLED_PATH } from '../migrate/versions';
import { securityUpdateOf } from '../upgrade';
import { operationBlocks } from '../validate/holds';

/*
 * The "Security update" notice (C0 release fix): when an earlier revision of this backend was
 * generated, the user may have deployed it, and a new pack does not change a live database. The
 * notice says what changed, what is held, and how to apply the migrations that remove the old
 * access. Since C1 checkpoint C the removal is part of every Supabase delta and adoption (no
 * separate security file). Go Ship never applies them.
 */

type C = BackendContractContent;
type Previous = Array<C & { revision?: number }>;

export interface PackSecurityUpdate {
  /** Earlier revisions this update covers. */
  fromRevisions: number[];
  /** Plain lines: access the earlier revisions had and this one does not. */
  changes: string[];
  /** Database functions of earlier revisions that the update removes. */
  removedFunctions: string[];
  /** Operations this revision holds (not generated). */
  held: string[];
  /** Files of the update, in the order to use them. */
  files: string[];
}

const pgRoleName = (c: C, role: string) =>
  role === 'anon' || c.roles.find((r) => r.name === role)?.auth === 'anonymous'
    ? 'anon'
    : 'authenticated';

/** Old policies by Go Ship's names that the update removes, as plain lines. */
function oldPolicyLines(previous: Previous, plan: SecurityUpdatePlan): string[] {
  const dropping = new Set(plan.policies.map(([t, n]) => `${t}|${n}`));
  const lines = new Set<string>();
  for (const p of previous)
    for (const pol of p.policies) {
      const table = p.entities.find((e) => e.name === pol.entity)?.table;
      if (!table) continue;
      const name = `${table}_${pol.action}_${pgRoleName(p, pol.role)}`;
      if (dropping.has(`${table}|${name}`))
        lines.add(
          `Old rule removed: ${pol.role} could ${pol.action} ${pol.entity} rows (${pol.condition === 'all' ? 'every row' : `${pol.condition} rows`}).`,
        );
    }
  return [...lines];
}

/** `files`: the pack's migration-path files (deltas, preflight, adoption), in order. */
export function securityUpdateOfPack(
  c: C,
  previous: Previous,
  files: string[],
): PackSecurityUpdate | null {
  const plan = securityUpdatePlan(c, previous);
  const flag = securityUpdateOf(c);
  const changes = [...(flag?.changes ?? []), ...(plan ? oldPolicyLines(previous, plan) : [])];
  const removes =
    !!plan && (plan.functions.length > 0 || plan.helpers.length > 0 || plan.dropped.length > 0);
  // Only when earlier revisions had access this one does not: otherwise there is nothing to do.
  if (!flag && !changes.length && !removes) return null;
  return {
    fromRevisions: plan?.fromRevisions ?? (flag ? [flag.fromRevision] : []),
    changes: [...new Set(changes)],
    removedFunctions: plan?.functions ?? [],
    held: operationBlocks(c).map((f) => f.subject),
    files,
  };
}

/** The pack's first-phase section; empty when no earlier revision exists. */
export function securitySection(
  u: PackSecurityUpdate | null,
  target: C['target'],
  testCommand: string,
): string[] {
  if (!u) return [];
  const revs = u.fromRevisions.map((r) => `revision ${r}`).join(', ');
  const preflight = u.files.find((f) => /^goship\/preflight\/r\d+\.sql$/.test(f));
  const recovery = preflight?.replace('preflight', 'recovery').replace(/\.sql$/, '.md');
  const common = [
    `1. Back up the database${target === 'supabase' ? ' (Supabase dashboard → Database → Backups)' : ''}, or work on a copy.`,
    `2. On **staging**, run \`${INSTALLED_PATH}\` (read-only): it says which Go Ship revision the database is at. If it has no Go Ship ledger yet (built before this Go Ship version), run \`goship/adopt/r<N>.sql\` once, for the oldest revision it shows with 0 missing and 0 different columns. The older separate security file (\`…_backend_contract_security.sql\`) is no longer needed; if you already ran it, nothing breaks.`,
    `3. Run \`${preflight ?? 'the preflight file'}\` (read-only) and keep its output: every check must be 0${target === 'supabase' ? ', and it lists every rule and function that will be removed, with its full definition' : ''}.`,
  ];
  const steps =
    target === 'supabase'
      ? [
          ...common,
          `4. Apply the migrations (\`supabase db push\`; add \`--include-all\` if you keep newer migrations of your own). Each one checks the Go Ship ledger, runs once, and fails if any old access is still there.`,
          `5. Run \`${testCommand}\`: every test must pass. Then try the app's main journeys as two different users.`,
          `6. Only then repeat steps 1–5 on production.`,
          `If something breaks, read \`${recovery ?? 'goship/recovery'}\`. Do not re-create the removed rules: they are the security problem.`,
        ]
      : [
          ...common,
          `4. Apply the migrations, then replace the generated server runtime and \`contract.json\` with this pack's files (authorization lives there; the runtime refuses to serve until the database ledger is at this revision).`,
          `5. Run \`${testCommand}\` on staging: every test must pass. Then try the app's main journeys as two different users.`,
          `6. Only then deploy to production.`,
        ];
  return [
    '',
    '## Security update — read this if you already built or deployed an earlier version',
    `Go Ship generated this backend before (${revs}). Those versions gave some users access to other users' data (see below). **A new Go Ship version does not change an app you already deployed**: your live database or server keeps the old access until you apply this update yourself. Go Ship never changes your production database.`,
    ...(u.changes.length ? ['', '**What changed**', ...u.changes.map((x) => `- ${x}`)] : []),
    ...(u.removedFunctions.length
      ? [
          '',
          `**Database functions removed:** ${u.removedFunctions.map((x) => `\`${x}\``).join(', ')} (callable by any user with the role, for every user's rows).`,
        ]
      : []),
    ...(u.held.length
      ? ['', `**Held actions** (not generated now, see below): ${u.held.join(', ')}.`]
      : []),
    '',
    '**How to apply it safely**',
    ...steps,
  ];
}
