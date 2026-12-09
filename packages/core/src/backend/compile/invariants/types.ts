import type {
  BackendContractContent,
  CheckTest,
  ContractEntity,
  FieldRef,
  RuleSpec,
} from '@go-ship/schemas';

/* The shapes of the C3-B invariant plan, and the name lookups every planner shares. */

export const DB_KINDS = ['unique', 'check', 'exclusion', 'reference', 'immutable', 'transition'];

export type C = Pick<
  BackendContractContent,
  'entities' | 'invariants' | 'stateMachines' | 'operations'
>;
export type Spec<K extends RuleSpec['kind']> = Extract<RuleSpec, { kind: K }>;
export interface Where {
  column: string;
  in: string[];
}

interface Base {
  /** The rules this artifact enforces (`INV-n`). */
  ids: string[];
  table: string;
  entity: string;
  /** Its database name (constraint, index, or trigger and function). */
  name: string;
  /** true: a structure constraint Go Ship already emits; only the marker is added. */
  reused: boolean;
}
export type InvArtifact = Base &
  (
    | { kind: 'unique'; columns: string[]; where: Where | null }
    | { kind: 'check'; column: string; test: CheckTest; other: string | null }
    | { kind: 'exclusion'; resource: string; start: string; end: string; active: Where | null }
    | { kind: 'reference'; column: string; to: string }
    | { kind: 'immutable'; rules: { id: string; columns: string[]; after: Where | null }[] }
    | {
        kind: 'transition';
        column: string;
        rules: { id: string; moves: Move[] }[];
        legal: Move[];
        /** true: an operation moves the state by a direct table write (no API-role guard). */
        direct: boolean;
      }
  );
export interface Move {
  from: string;
  to: string;
  operation: string;
}

export interface InvariantPlan {
  artifacts: InvArtifact[];
  /** Typed database rules no artifact can enforce yet, with the reason (none in the fixtures). */
  uncompiled: { id: string; reason: string }[];
}

export const entityOf = (c: C, name: string) => c.entities.find((e) => e.name === name);
export const col = (e: ContractEntity, r: FieldRef) =>
  e.fields.find((f) => f.name === r.field)?.column;
export const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export const where = (
  e: ContractEntity,
  w: { field: FieldRef; in: string[] } | null,
): Where | null => (w ? { column: col(e, w.field) ?? w.field.field, in: w.in } : null);

/** The rules typed as a database kind, in contract order. */
