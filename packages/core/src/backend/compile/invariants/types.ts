import type {
  BackendContractContent,
  CheckTest,
  ContractEntity,
  FieldRef,
  RuleSpec,
} from '@go-ship/schemas';

/* The shapes of the C3-B invariant plan, and the name lookups every planner shares. */

export const DB_KINDS = ['unique', 'check', 'exclusion', 'reference', 'immutable', 'transition'];
/** C3-C1: server kinds that depend only on rows, so they compile to database triggers too. */
export const TRIGGER_SERVER_KINDS = ['capacity', 'derived'];
/** Every kind with a database artifact (C3-B and C3-C1). */
export const ARTIFACT_KINDS = [...DB_KINDS, ...TRIGGER_SERVER_KINDS];

export type C = Pick<
  BackendContractContent,
  'entities' | 'invariants' | 'stateMachines' | 'operations'
> &
  Partial<Pick<BackendContractContent, 'target'>>;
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
    | {
        kind: 'exclusion';
        resource: string;
        start: string;
        end: string;
        active: Where | null;
        /** V1 (C5): date columns compare a `daterange`. */
        dates: boolean;
        /** V1 (C5): inclusive dates: the end day is booked too. */
        inclusive: boolean;
      }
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
    | CapacityArtifact
    | DerivedArtifact
  );

/**
 * C3-C1 capacity (plan §3.2): the trigger lives on the counted table (`table`); `link` is its
 * column pointing at the parent row. `remaining`: `limit` is the parent's counter of what is left;
 * `total`: the parent's (or a constant) whole capacity.
 */
export interface CapacityArtifact {
  kind: 'capacity';
  model: 'remaining' | 'total';
  link: string;
  parentTable: string;
  parentEntity: string;
  limit: { column: string } | { value: number };
  /** The counted row's quantity column, or null for 1 per row. */
  quantity: string | null;
  active: Where | null;
  /** Moves of the active field that give capacity back (`remaining` only). */
  release: { from: string; to: string }[];
  operations: string[];
}

/** C3-C1 derived (plan §3.3): the trigger on `table` keeps `column` equal to its source. */
export interface DerivedArtifact {
  kind: 'derived';
  column: string;
  source:
    | { as: 'snapshot'; link: string; table: string; column: string }
    | { as: 'total'; table: string; link: string; sum: string };
}
export interface Move {
  from: string;
  to: string;
  operation: string;
}

export interface InvariantPlan {
  artifacts: InvArtifact[];
  /** Typed database rules no artifact can enforce yet, with the reason (none in the fixtures). */
  uncompiled: { id: string; reason: string }[];
  /** C3-C1: compiled but not shipped, because shipping would change an operation (plan §9.5). */
  withheld: { id: string; name: string; reason: string }[];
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
