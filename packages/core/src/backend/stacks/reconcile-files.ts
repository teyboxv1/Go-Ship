import type { BackendContractContent } from '@go-ship/schemas';
import type { BackendFile } from '../compile';
import { invariantPlan, RECONCILE_MODES, reconcilePath, reconcileSql } from '../compile/invariants';

/*
 * C3-C1 (plan §9.2): for every shipped `remaining` capacity counter, the two reconciliation
 * scripts and a README. A database with earlier counted rows refuses the migration until one of
 * them has run; the README and the migration's own message say the protection is NOT active then.
 */
export function reconcileFiles(c: BackendContractContent, supabase: boolean): BackendFile[] {
  const caps = invariantPlan(c).artifacts.filter(
    (a) => a.kind === 'capacity' && a.model === 'remaining',
  );
  if (!caps.length) return [];
  const files = caps.flatMap((a) =>
    a.kind === 'capacity'
      ? RECONCILE_MODES.map((m) => ({
          path: reconcilePath(a, m),
          content: reconcileSql(a, m, supabase),
        }))
      : [],
  );
  const lines = caps.map((a) =>
    a.kind === 'capacity' && 'column' in a.limit
      ? `- ${a.ids.join(', ')}: \`${a.parentTable}.${a.limit.column}\` against \`${a.table}\` — \`${reconcilePath(a, 'remaining-now')}\` (it already counts what is left) or \`${reconcilePath(a, 'subtract-sold')}\` (it was the starting count; past rows are subtracted once).`
      : '',
  );
  const readme = `# Turning on capacity protection on an existing database

The migration adds triggers that refuse a write when not enough is left. On a NEW database it just applies.

On a database that already has rows using the capacity, Go Ship cannot know what the counter means, so the migration STOPS with "Go Ship INV-n: existing … rows already used …". **Until it runs, the protection is NOT active**: the database is at the earlier revision (see \`public.goship_revisions\`), and nothing refuses a write beyond what is left.

To turn it on, pick ONE script per counter, run it once as the database owner, then run the migration again:

${lines.join('\n')}

Each script records your choice in \`public.goship_reconciliations\` and does nothing if run again. It never edits the counted rows (your orders stay as they are). It refuses if the protection is already on, and the subtracting script refuses (and lists the rows) if a counter would go below 0: fix those counts first.

Rolling back a later revision keeps this protection on.
`;
  return [...files, { path: 'goship/reconcile/README.md', content: readme }];
}
