import type { ContractEntity } from '@go-ship/schemas';
import { statesOf } from '../../typing/refs';
import { ident } from './names';
import { col, entityOf, where, type C, type InvArtifact, type Move, type Spec } from './types';

/* Trigger kinds (C3-B): immutability per table, legal moves per state field. */

function machineMoves(c: C, e: ContractEntity, column: string): Move[] {
  const m = c.stateMachines.find(
    (s) =>
      s.entity === e.name &&
      (s.field === column || col(e, { entity: e.name, field: s.field }) === column),
  );
  return (m?.transitions ?? []).map((t) => ({ from: t.from, to: t.to, operation: t.operation }));
}

export function triggerArtifact(
  c: C,
  id: string,
  s: Spec<'immutable'> | Spec<'transition'>,
): InvArtifact | string {
  if (s.kind === 'immutable') {
    const e = entityOf(c, s.entity);
    const cols = e ? s.fields.map((f) => col(e, f)) : [];
    if (!e || cols.some((x) => !x)) return 'its fields are not columns';
    const rule = { id, columns: cols as string[], after: where(e, s.after) };
    const name = ident(`goship_immutable_${e.table}`);
    return {
      ids: [id],
      table: e.table,
      entity: e.name,
      kind: 'immutable',
      rules: [rule],
      name,
      reused: false,
    };
  }
  const e = entityOf(c, s.field.entity);
  const column = e && col(e, s.field);
  if (!e || !column) return 'its field is not a column';
  const states = statesOf(c, s.field) ?? [];
  const moves = s.moves.map((m) => ({ from: m.from, to: m.to, operation: m.operation }));
  if (moves.some((m) => !states.includes(m.from) || !states.includes(m.to)))
    return 'a move names a state the field does not have';
  const legal = [...machineMoves(c, e, column)];
  for (const m of moves) if (!legal.some((x) => x.from === m.from && x.to === m.to)) legal.push(m);
  const name = ident(`goship_transition_${e.table}_${column}`);
  const direct = legal.some(
    (m) => c.operations.find((o) => o.id === m.operation)?.transport === 'table',
  );
  return {
    ids: [id],
    table: e.table,
    entity: e.name,
    kind: 'transition',
    column,
    rules: [{ id, moves }],
    legal,
    direct,
    name,
    reused: false,
  };
}
