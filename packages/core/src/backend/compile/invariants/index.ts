import type { Identity } from '../identity';
import { invariantPlan } from './plan';
import { artifactSql, dropSql } from './sql';

type C = Parameters<typeof invariantPlan>[0];

/** The SQL of every typed database rule, after the tables (re-runnable, see `sql.ts`). */
export function invariantsSql(c: C, identity: Identity): string[] {
  const supabase = identity.users === 'auth.users';
  return invariantPlan(c).artifacts.map((a) => artifactSql(a, supabase));
}

/**
 * Rollback from `to` back to `from`: the artifacts `to` created that `from` did not have, removed
 * (newest first). A reused structure constraint is the structure's to keep or drop.
 */
export function invariantRollbackSql(from: C, to: C): string[] {
  const key = (a: { kind: string; table: string; name: string }) =>
    `${a.kind}:${a.table}:${a.name}`;
  const before = new Set(invariantPlan(from).artifacts.map(key));
  return invariantPlan(to)
    .artifacts.filter((a) => !a.reused && !before.has(key(a)))
    .map(dropSql)
    .reverse();
}

export {
  DB_KINDS,
  dbRules,
  invariantPlan,
  planInvariants,
  type InvArtifact,
  type InvariantPlan,
} from './plan';
export { dropSql, markerSql } from './sql';
export { brokenSql } from './broken';
export { invariantTests } from './pgtap';
