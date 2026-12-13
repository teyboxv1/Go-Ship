import type { BackendContractContent, FieldRef, Invariant, Operation } from '@go-ship/schemas';
import { heldOperations } from '../../validate/holds';
import { inputColumns } from '../rpc-parts';
import { ident } from '../invariants/names';
import { col, entityOf, where, type Spec } from '../invariants/types';
import { movesOf } from '../moves';
import type { PathStep, PreArtifact, PrePlan, PreTest } from './types';

/*
 * C3-C2: which typed preconditions compile, for the operations of this contract (a held operation
 * is not in the contract the stacks see, so it gets nothing). Every value a check reads comes from
 * stored rows or the signed-in caller; the request body only names the row the path starts at.
 * Anything Go Ship cannot place exactly stays uncompiled, with the reason, and its operation held.
 */

type C = Pick<BackendContractContent, 'entities' | 'invariants' | 'stateMachines' | 'operations'> &
  Partial<Pick<BackendContractContent, 'validation'>>;
type Pre = Invariant & { spec: Spec<'precondition'> };

export const preconditionRules = (c: Pick<C, 'invariants'>) =>
  c.invariants.filter(
    (v): v is Pre => v.typing?.state === 'typed' && v.spec?.kind === 'precondition',
  );

/** The state moves the operation makes, by target (C3-D1: one or more). */
function opMoves(c: C, op: Operation) {
  const m = movesOf(c, op);
  return m && m.targets.length ? { column: m.column, targets: m.targets.map((t) => t.to) } : null;
}

/** Each field of the chain but the last must link to the next field's entity. */
function steps(c: C, chain: FieldRef[]): PathStep[] | string {
  const out: PathStep[] = [];
  for (const [i, r] of chain.entries()) {
    const e = entityOf(c, r.entity);
    const f = e?.fields.find((x) => x.name === r.field);
    if (!e || !f) return `${r.entity}.${r.field} is not a column`;
    const next = chain[i + 1];
    if (next && (f.type !== 'ref' || f.ref !== next.entity))
      return `${r.entity}.${r.field} does not link to ${next.entity}`;
    out.push({ table: e.table, column: f.column });
  }
  return out;
}

function pathTest(c: C, op: Operation, s: Spec<'precondition'>): PreTest | string {
  const t = s.test;
  if (t.form === 'count') return 'not a path';
  const chain = t.form === 'actor' ? t.path : [...t.path, t.field];
  if (chain[0]!.entity !== op.entities[0]) return `its path does not start at ${op.entities[0]}`;
  const read = steps(c, chain);
  if (typeof read === 'string') return read;
  const [first, ...rest] = read;
  let key: string | null = null;
  if (op.effect === 'create') {
    // The new row's value would come from the request body: never trusted as identity or state.
    if (!rest.length) return 'its value would come from the request body';
    const e = entityOf(c, op.entities[0]!)!;
    key = inputColumns(e, op).find((i) => i.field.column === first!.column)?.key ?? null;
    if (!key) return `${op.id} does not take ${chain[0]!.field}, where the path starts`;
  }
  return {
    form: t.form,
    start: { ...first!, key },
    steps: rest,
    test: t.test,
    values: t.form === 'linked' ? t.values : [],
  };
}

function countTest(c: C, op: Operation, s: Spec<'precondition'>): PreTest | string {
  const t = s.test;
  if (t.form !== 'count') return 'not a count';
  if (op.effect === 'create') return 'it counts the rows of a row that does not exist yet';
  const child = entityOf(c, t.child);
  const link = child && t.link.entity === child.name ? col(child, t.link) : undefined;
  const f = child?.fields.find((x) => x.name === t.link.field);
  if (!child || !link || f?.type !== 'ref' || f.ref !== op.entities[0])
    return `${t.child}.${t.link.field} does not link to ${op.entities[0]}`;
  const w = where(child, t.where);
  if (t.where && !child.fields.some((x) => x.column === w?.column))
    return 'its state field is not a column';
  return {
    form: 'count',
    child: child.table,
    childEntity: child.name,
    link,
    where: w,
    comparator: t.comparator,
    n: t.n,
    lock: t.comparator === '>' || t.comparator === '>=' ? 'rows' : 'parent',
  };
}

/** Another operation making the guarded write by the table API (the check could be skipped). */
function directWriter(c: C, op: Operation, to: string | null): string | null {
  const e = op.entities[0];
  const other = c.operations.find(
    (o) =>
      o.id !== op.id &&
      o.transport === 'table' &&
      (to === null
        ? o.effect === 'create' && (o.entities[0] === e || o.nested.some((n) => n.entity === e))
        : o.effect === 'transition' &&
          c.stateMachines.some(
            (m) => m.entity === e && m.transitions.some((t) => t.operation === o.id && t.to === to),
          )),
  );
  return other?.id ?? null;
}

function artifactOf(c: C, v: Pre): PreArtifact | string {
  const s = v.spec;
  const op = c.operations.find((o) => o.id === s.operation);
  if (!op) return 'held';
  const e = entityOf(c, op.entities[0] ?? '');
  if (!e) return `${op.id} has no table`;
  if (op.transport !== 'rpc' && op.transport !== 'http')
    return `${op.id} writes its table directly; a precondition needs its function`;
  if (op.effect !== 'create' && op.effect !== 'transition')
    return `C3-C2 compiles preconditions on creates and state moves, not on ${op.effect}`;
  const moves = op.effect === 'transition' ? opMoves(c, op) : null;
  if (op.effect === 'transition' && !moves) return `${op.id} has no state move`;
  if (s.move && !moves) return 'it guards a state move, and the operation makes none';
  if (s.move && moves && !moves.targets.includes(s.move.to))
    return `${op.id} never moves to ${s.move.to} (it moves to ${moves.targets.join(', ')})`;
  // C3-D1: with several targets, a rule guards the one move it names (never all, never a default).
  if (!s.move && moves && moves.targets.length > 1)
    return `${op.id} moves to ${moves.targets.join(' or ')}; the rule must name the move it guards`;
  const made = moves ? { column: moves.column, to: s.move?.to ?? moves.targets[0]! } : null;
  const test = s.test.form === 'count' ? countTest(c, op, s) : pathTest(c, op, s);
  if (typeof test === 'string') return test;
  const other = directWriter(c, op, made?.to ?? null);
  if (other) return `${other} makes the same write through the table API, which no check guards`;
  return {
    id: v.id,
    statement: v.statement,
    operation: op.id,
    entity: e.name,
    table: e.table,
    effect: op.effect,
    move: made ? { column: made.column, from: s.move?.from ?? null, to: made.to } : null,
    test,
    name: ident(`goship_pre_${e.table}_${v.id.toLowerCase().replace(/\W/g, '_')}`),
  };
}

/** Held operations are left out whether `c` is the full contract or the one the stacks see. */
function generated(c: C): C {
  if (!c.validation) return c;
  const held = heldOperations(c as BackendContractContent);
  return { ...c, operations: c.operations.filter((o) => !held.has(o.id)) };
}

/** The compiled preconditions of the operations Go Ship generates (never a held one). */
export function preconditionPlan(contract: C): PrePlan {
  const c = generated(contract);
  const out: PrePlan = { compiled: [], uncompiled: [] };
  for (const v of preconditionRules(c)) {
    const got = artifactOf(c, v);
    if (typeof got !== 'string') out.compiled.push(got);
    else if (got !== 'held') out.uncompiled.push({ id: v.id, reason: got });
  }
  return out;
}

/** The compiled preconditions of one operation, in contract order. */
export const preconditionsOf = (c: C, op: string) =>
  preconditionPlan(c).compiled.filter((a) => a.operation === op);
