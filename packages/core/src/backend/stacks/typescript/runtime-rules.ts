import type { BackendContractContent } from '@go-ship/schemas';
import { invariantPlan } from '../../compile/invariants';
import { preconditionsPlan } from '../../compile/preconditions';
import { inputColumns } from '../../compile/rpc-parts';

/*
 * C3-C1: the capacity and derived rules the database enforces (by trigger, plan §3.1), as the
 * generated runtimes and their test suites see them. The runtimes do not re-implement them — the
 * trigger is the enforcement on every path; a refusal comes back as `rule_broken`. The suites use
 * this to prove it (`[INV-n]` tests). Only shipped artifacts are listed (never a withheld one).
 */

type C = BackendContractContent;

/**
 * Rule ids the shipped pack compiles (C3-C1 database artifacts, C3-C2 preconditions): their rule
 * file needs no TODO for them.
 */
export const compiledServerRules = (c: C) =>
  new Set([
    ...invariantPlan(c)
      .artifacts.filter((a) => a.kind === 'capacity' || a.kind === 'derived')
      .flatMap((a) => a.ids),
    ...preconditionsPlan(c).compiled.map((a) => a.id),
  ]);

/** C3-C2: the preconditions the runtimes check (only those of operations they serve). */
export const runtimePreconditions = (c: C) =>
  preconditionsPlan(c).compiled.map((a) => ({
    rules: [a.id],
    operation: a.operation,
    table: a.table,
    move: a.move,
    ...(a.test.form === 'count'
      ? {
          form: 'count' as const,
          child: a.test.child,
          link: a.test.link,
          where: a.test.where,
          comparator: a.test.comparator,
          n: a.test.n,
          lock: a.test.lock,
        }
      : {
          form: a.test.form,
          start: { column: a.test.start.column, key: a.test.start.key },
          steps: a.test.steps,
          test: a.test.test,
          values: a.test.values,
        }),
  }));

/** Where the operation sends the counted row: its own input, or one nested group (order lines). */
function placeOf(c: C, opId: string, entity: string, link: string, quantity: string | null) {
  const op = c.operations.find((o) => o.id === opId);
  const main = op && c.entities.find((e) => e.name === op.entities[0]);
  if (!op || !main) return null;
  const keyOf = (e: typeof main, input: string[], column: string | null) =>
    column
      ? (inputColumns(e, { input }).find((i) => i.field.column === column)?.key ?? null)
      : null;
  if (main.name === entity)
    return {
      operation: op.id,
      group: null,
      linkKey: keyOf(main, op.input, link),
      quantityKey: keyOf(main, op.input, quantity),
    };
  const n = op.nested.find((x) => x.entity === entity);
  const ne = n && c.entities.find((e) => e.name === n.entity);
  if (!n || !ne) return null;
  return {
    operation: op.id,
    group: n.key,
    linkKey: keyOf(ne, n.input, link),
    quantityKey: keyOf(ne, n.input, quantity),
  };
}

export function runtimeRules(c: C) {
  const plan = invariantPlan(c);
  const preconditions = runtimePreconditions(c);
  return {
    // C3-C2: only when one compiles, so every other app's contract is byte-identical.
    ...(preconditions.length ? { preconditions } : {}),
    capacity: plan.artifacts.flatMap((a) =>
      a.kind === 'capacity'
        ? [
            {
              rules: a.ids,
              entity: a.entity,
              table: a.table,
              link: a.link,
              parent: a.parentEntity,
              parentTable: a.parentTable,
              model: a.model,
              counter: 'column' in a.limit ? a.limit.column : null,
              limit: 'value' in a.limit ? a.limit.value : null,
              quantity: a.quantity,
              writes: a.operations
                .map((o) => placeOf(c, o, a.entity, a.link, a.quantity))
                .filter((x) => x !== null),
            },
          ]
        : [],
    ),
    derived: plan.artifacts.flatMap((a) =>
      a.kind === 'derived' && a.source.as === 'snapshot'
        ? [
            {
              rules: a.ids,
              entity: a.entity,
              table: a.table,
              column: a.column,
              link: a.source.link,
              sourceTable: a.source.table,
              sourceColumn: a.source.column,
            },
          ]
        : [],
    ),
  };
}
