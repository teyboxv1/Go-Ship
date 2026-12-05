import type { BackendContractContent } from '@go-ship/schemas';
import type { BackendFile } from '../compile';
import { securityUpdateFiles, type SecurityUpdatePlan } from '../compile/security-update';
import { securityUpdateOf } from '../upgrade';
import { operationBlocks } from '../validate/holds';

/*
 * The "Security update" notice (C0 release fix): when an earlier revision of this backend was
 * generated, the user may have deployed it, and a new pack does not change a live database. The
 * notice says what changed, what is held, which files remove the old access and how to apply
 * them safely. Go Ship never applies them.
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

export function securityUpdateOfPack(
  c: C,
  previous: Previous,
  revision: number,
): { update: PackSecurityUpdate; files: BackendFile[] } | null {
  const sql = securityUpdateFiles(c, previous, revision);
  const flag = securityUpdateOf(c);
  const changes = [...(flag?.changes ?? []), ...(sql ? oldPolicyLines(previous, sql.plan) : [])];
  const removes =
    !!sql &&
    (sql.plan.functions.length > 0 || sql.plan.helpers.length > 0 || sql.plan.dropped.length > 0);
  // Only when earlier revisions had access this one does not: otherwise there is nothing to do.
  if (!flag && !changes.length && !removes) return null;
  return {
    update: {
      fromRevisions: sql?.plan.fromRevisions ?? (flag ? [flag.fromRevision] : []),
      changes: [...new Set(changes)],
      removedFunctions: sql?.plan.functions ?? [],
      held: operationBlocks(c).map((f) => f.subject),
      files: sql?.files.map((f) => f.path) ?? [],
    },
    files: sql?.files ?? [],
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
  const steps =
    target === 'supabase'
      ? [
          `1. Back up the database (Supabase dashboard → Database → Backups), or run on a copy.`,
          `2. On **staging**, run \`${u.files[1] ?? 'the preflight file'}\` (read-only) and keep its output: it lists every rule and function that will be removed, with its full definition.`,
          `3. Apply the new migrations on staging (\`supabase db push\`): first the backend contract migration, then \`${u.files[0] ?? 'the security update'}\`.`,
          `4. Run \`${u.files[2] ?? 'the verify file'}\`: it fails if any old access is still there.`,
          `5. Run \`${testCommand}\`: every test must pass. Then try the app's main journeys as two different users.`,
          `6. Only then repeat steps 1–5 on production.`,
          `If something breaks, restore the backup. Do not re-create the removed rules: they are the security problem.`,
        ]
      : [
          `1. Replace the generated server runtime and \`contract.json\` with this pack's files (authorization lives there).`,
          `2. Run \`${testCommand}\` on staging: every test must pass. Then try the app's main journeys as two different users.`,
          `3. Only then deploy to production.`,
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
