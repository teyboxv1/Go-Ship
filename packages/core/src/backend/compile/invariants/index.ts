import type { Identity } from '../identity';
import { marker } from './names';
import { invariantPlan } from './plan';
import { artifactSql, dropSql } from './sql';

type C = Parameters<typeof invariantPlan>[0];

/** Kinds that harden integrity: a rollback keeps them (plan §9.3, never re-open overselling). */
export const KEPT_ON_ROLLBACK = ['capacity', 'derived'];

/**
 * The SQL of every typed database rule, after the tables (re-runnable, see `sql.ts`). `all`: the
 * test-only compile, with the artifacts withheld from the shipped pack (plan §9.5).
 */
export function invariantsSql(c: C, identity: Identity, opts: { all?: boolean } = {}): string[] {
  const supabase = identity.users === 'auth.users';
  return invariantPlan(c, opts).artifacts.map((a) => artifactSql(a, supabase));
}

const key = (a: { kind: string; table: string; name: string }) => `${a.kind}:${a.table}:${a.name}`;

/**
 * Rollback from `to` back to `from`: the artifacts `to` created that `from` did not have, removed
 * (newest first). A reused structure constraint is the structure's to keep or drop. Capacity and
 * derived artifacts are never removed: rolling back must not re-open overselling (plan §9.3).
 */
export function invariantRollbackSql(from: C, to: C): string[] {
  const before = new Set(invariantPlan(from).artifacts.map(key));
  return invariantPlan(to)
    .artifacts.filter((a) => !a.reused && !before.has(key(a)) && !KEPT_ON_ROLLBACK.includes(a.kind))
    .map(dropSql)
    .reverse();
}

/** What a rollback from `to` to `from` keeps on purpose (named in the rollback's notice). */
export function keptOnRollback(from: C, to: C): string[] {
  const before = new Set(invariantPlan(from).artifacts.map(key));
  return invariantPlan(to)
    .artifacts.filter((a) => !before.has(key(a)) && KEPT_ON_ROLLBACK.includes(a.kind))
    .map((a) => `${a.name} (${marker(a.ids)})`);
}

export {
  ARTIFACT_KINDS,
  DB_KINDS,
  TRIGGER_SERVER_KINDS,
  dbRules,
  invariantPlan,
  planInvariants,
  type InvArtifact,
  type InvariantPlan,
} from './plan';
export { dropSql, markerSql } from './sql';
export { brokenSql } from './broken';
export { invariantTests } from './pgtap';
export { RECONCILE_MODES, reconcilePath, reconcileSql, type ReconcileMode } from './reconcile';
