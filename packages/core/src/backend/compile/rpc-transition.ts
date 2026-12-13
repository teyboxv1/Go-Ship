import type {
  BackendContractContent,
  ContractEntity,
  Operation,
  StateMachine,
} from '@go-ship/schemas';
import { movesOf, multiTarget, TARGET_KEY, type Target } from './moves';
import { PRE_DECLARE, preconditionSql } from './preconditions/rpc';
import { deny, moveGuard, newRowCheck } from './rpc-guards';
import { lit, q } from './sql';

type C = BackendContractContent;

/** One target's move: scope (42501), its preconditions, the guarded update, the new row's check. */
function moveLines(
  c: C,
  op: Operation,
  e: ContractEntity,
  field: string,
  t: { to: string; froms: string[]; by: string[] },
  pre: string[],
): string[] {
  return [
    // Out of scope first (42501, as RLS would refuse it), then the state check (P0001).
    `  if not exists (select 1 from public.${q(e.table)} where id = (payload->>'id')::uuid and (${moveGuard(c, e, t.by)})) then`,
    ...deny(`Not found or not yours`),
    `  end if;`,
    // C3-C2: preconditions, on stored rows only, before the move.
    ...pre,
    `  update public.${q(e.table)} set ${q(field)} = ${lit(t.to)}`,
    `   where id = (payload->>'id')::uuid`,
    `     and ${q(field)} in (${t.froms.map(lit).join(', ')})`,
    `     and (${moveGuard(c, e, t.by)})`,
    `   returning to_jsonb(${q(e.table)}.*) into result;`,
    `  if result is null then`,
    ...deny(`Not allowed: this ${e.name} cannot move to ${t.to} now`, 'P0001'),
    `  end if;`,
    ...newRowCheck(c, e, t.by, 'update', true, false),
  ];
}

/** C3-D1: the target is the caller's, checked against the declared ones; one block per target. */
function targetLines(c: C, op: Operation, e: ContractEntity, field: string, targets: Target[]) {
  const names = targets.map((t) => t.to);
  const key = lit(TARGET_KEY);
  return [
    `  -- C3-D1: ${op.id} moves to one of ${names.join(', ')}; the caller names it (never a default).`,
    `  if coalesce(payload->>${key}, '') not in (${names.map(lit).join(', ')}) then`,
    ...deny(`Choose what this ${e.name} moves to: ${names.join(', ')}`, '22023'),
    `  end if;`,
    ...targets.flatMap((t, i) => [
      `  ${i ? 'elsif' : 'if'} payload->>${key} = ${lit(t.to)} then`,
      ...moveLines(c, op, e, field, t, preconditionSql(c, op, t.to)).map((l) => `  ${l}`),
    ]),
    `  end if;`,
  ];
}

/**
 * The body of a status move. One target: exactly as before C3-D1 (its target is implicit).
 * More than one: the caller names the target, each with its own source states, roles and
 * preconditions, and anything else is refused (22023) before any row is read.
 */
export function transitionBody(
  c: C,
  op: Operation,
  e: ContractEntity,
  machine: StateMachine,
  locks: string[],
  todos: string[],
) {
  const m = movesOf(c, op);
  if (multiTarget(m)) {
    const pre = m.targets.some((t) => preconditionSql(c, op, t.to).length);
    return {
      kind: 'transition' as const,
      complete: true,
      inputs: [],
      declare: pre ? PRE_DECLARE : [],
      lines: [...locks, ...targetLines(c, op, e, machine.field, m.targets), ...todos],
    };
  }
  const moves = machine.transitions.filter((t) => t.operation === op.id);
  const to = moves[0]!.to;
  const same = moves.filter((t) => t.to === to);
  const by = [...new Set(same.map((t) => t.by))];
  const pre = preconditionSql(c, op);
  return {
    kind: 'transition' as const,
    complete: true,
    inputs: [],
    declare: pre.length ? PRE_DECLARE : [],
    lines: [
      ...locks,
      ...moveLines(c, op, e, machine.field, { to, froms: same.map((t) => t.from), by }, pre),
      ...todos,
    ],
  };
}
