import type { BackendContractContent, Operation, StateMachine } from '@go-ship/schemas';

/*
 * C3-D1 (plan §9.4): the state moves of a transition operation, grouped by target. An operation
 * with one target behaves as it always has (its target is implicit). An operation with more than
 * one takes the target from the caller, under `TARGET_KEY`, and it must be one the operation
 * declares: the first target is never chosen silently. Each target keeps its own source states,
 * its own roles and (C3-C2) its own preconditions.
 */

type C = Pick<BackendContractContent, 'entities' | 'stateMachines'>;

/** The payload key naming the target of an operation that declares more than one. */
export const TARGET_KEY = 'to';

export interface Target {
  to: string;
  /** The states this target may be reached from. */
  froms: string[];
  /** The roles that may make this move. */
  by: string[];
}

export interface Moves {
  machine: StateMachine;
  /** The state column (the machine's field resolved to its column). */
  column: string;
  /** In declared order (the order each target first appears). */
  targets: Target[];
}

/** The machine an operation moves, on its own table; null when it moves none. */
export const machineOf = (c: Pick<C, 'stateMachines'>, op: Pick<Operation, 'id' | 'entities'>) =>
  c.stateMachines.find(
    (m) => m.entity === op.entities[0] && m.transitions.some((t) => t.operation === op.id),
  ) ?? null;

export function movesOf(c: C, op: Pick<Operation, 'id' | 'entities'>): Moves | null {
  const machine = machineOf(c, op);
  if (!machine) return null;
  const e = c.entities.find((x) => x.name === machine.entity);
  const column =
    e?.fields.find((f) => f.name === machine.field || f.column === machine.field)?.column ??
    machine.field;
  const targets: Target[] = [];
  for (const t of machine.transitions.filter((x) => x.operation === op.id)) {
    let got = targets.find((x) => x.to === t.to);
    if (!got) targets.push((got = { to: t.to, froms: [], by: [] }));
    if (!got.froms.includes(t.from)) got.froms.push(t.from);
    if (!got.by.includes(t.by)) got.by.push(t.by);
  }
  return { machine, column, targets };
}

/** True when the caller must name the target (more than one is declared). */
export const multiTarget = (m: Moves | null): m is Moves => (m?.targets.length ?? 0) > 1;
