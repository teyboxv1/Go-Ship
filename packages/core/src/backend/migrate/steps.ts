/*
 * One change of a migration delta. Every step says what it does in plain words, its forward SQL,
 * the read-only preflight query that tells whether existing data allows it, and whether the
 * rollback undoes it (or why not).
 */

export type StepKind =
  | 'add-table'
  | 'add-column'
  | 'set-not-null'
  | 'drop-not-null'
  | 'set-default'
  | 'widen-values'
  | 'add-unique'
  | 'drop-unique'
  | 'add-check'
  | 'drop-check'
  | 'add-exclusion'
  | 'drop-exclusion'
  | 'add-index'
  | 'drop-index'
  | 'set-delete-rule';

export interface Step {
  kind: StepKind;
  table: string;
  /** Plain line, e.g. `orders: new column note (text, nullable)`. */
  label: string;
  /** Forward SQL, run in the delta (empty when the revision's own SQL creates it, e.g. indexes). */
  sql: string;
  /** Read-only query returning one number: rows (or objects) that stop this step. */
  preflight?: string;
  /** SQL that undoes the step (reversible structure only). */
  rollback?: string;
  /** Why the rollback keeps it (data, or a looser rule that new rows may already rely on). */
  kept?: string;
}

export interface SchemaDiff {
  steps: Step[];
  /** Changes Go Ship does not migrate: each one blocks the pack (failed finding). */
  blocked: string[];
}

export const qt = (t: string) => `public."${t.replace(/"/g, '""')}"`;
