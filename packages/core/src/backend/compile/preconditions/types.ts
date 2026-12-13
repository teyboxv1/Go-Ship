import type { Comparator } from '@go-ship/schemas';
import type { Where } from '../invariants/types';

/*
 * C3-C2 (plan 2026-12-c3c2 §3): a compiled `precondition`. It guards one operation (or one state
 * move of it) and is checked inside the operation's own transaction, before its write: in the
 * Supabase function, and in the TypeScript and Laravel runtimes (one data-driven evaluator).
 */

/** One read along a path: `column` of the `table` row reached so far. */
export interface PathStep {
  table: string;
  column: string;
}

export type PreTest =
  | {
      form: 'count';
      child: string;
      childEntity: string;
      /** The child's column pointing at the operation's row. */
      link: string;
      where: Where | null;
      comparator: Comparator;
      n: number;
      /**
       * `rows`: `>`/`>=` lock the counted rows (for share) and count only those.
       * `parent`: every other comparator — a child-side trigger makes each change of the counted
       * set take the parent row (for share), and the operation holds it for update.
       */
      lock: 'rows' | 'parent';
    }
  | {
      /** `actor` (the caller is / is not the stored user) or `linked` (a stored value). */
      form: 'actor' | 'linked';
      /**
       * Where the path starts. `create`: the new row's link the operation takes (`key`), read
       * through the caller's visibility first; otherwise the stored target row's `column`.
       */
      start: { column: string; key: string | null; table: string };
      /** Reads after the start, each from the row the previous value points at. */
      steps: PathStep[];
      test: 'is' | 'is-not' | 'in' | 'not-in';
      values: string[];
    };

export interface PreArtifact {
  id: string;
  statement: string;
  operation: string;
  /** The operation's row (its first entity). */
  entity: string;
  table: string;
  effect: 'create' | 'transition';
  /**
   * A state move's column and the target it guards (C3-D1: the operation's only target, or the
   * one the rule names when it declares several); `from` set: only that move. Null on a create.
   */
  move: { column: string; from: string | null; to: string } | null;
  test: PreTest;
  /** Base name of its database artifacts (child-side trigger, direct-write guard). */
  name: string;
}

export interface PrePlan {
  compiled: PreArtifact[];
  /** Typed preconditions Go Ship cannot compile, with the reason (the operation stays held). */
  uncompiled: { id: string; reason: string }[];
}
