import type { ContractEntity, FieldRef, RuleSpec } from '@go-ship/schemas';
import { isAccountTable } from '../ownership';
import { capacity } from './capacity';
import {
  csv,
  entityNamed,
  fieldNamed,
  fieldOf,
  isOk,
  miss,
  ok,
  operationNamed,
  pathFrom,
  roleNamed,
  stateWhere,
  type C,
  type Got,
} from './refs';

/*
 * Server kinds from the draft's one-line spec (C3-A typing; compiled in C3-C):
 *   transition    `Task.status review>done` (only these moves of the state machine; none = all)
 *   capacity      see capacity.ts
 *   precondition  `decideManuscript in_review>accepted: count Review.manuscript where verdict in accept >= 2`
 *                 (a move after the operation guards only that move of its state machine)
 *                 `reserveEquipment: equipment.status not in failed`
 *                 `submitReview: actor is-not manuscript.author`
 *   derived       `Booking.total = flight.price` · `Order.total = sum OrderLine.subtotal by order`
 */

type Spec<K extends RuleSpec['kind']> = Extract<RuleSpec, { kind: K }>;
const NUMERIC = new Set(['int', 'numeric', 'money']);

export { capacity };

export function transition(c: C, line: string): Got<Spec<'transition'>> {
  const m = /^\s*(\w+)\.(\w+)\s*(.*)$/.exec(line);
  if (!m) return miss(`"${line.trim()}" is not \`Table.field from>to,…\``);
  const e = entityNamed(c, m[1]!);
  if (!isOk(e)) return e;
  const f = fieldNamed(e.ok, m[2]!);
  if (!isOk(f)) return f;
  const column = fieldOf(c, f.ok)?.column;
  const sm = c.stateMachines.find(
    (s) => s.entity === e.ok.name && (s.field === f.ok.field || s.field === column),
  );
  if (!sm) return miss(`${e.ok.name}.${f.ok.field} has no state machine`);
  const wanted = csv(m[3] ?? '').map((x) => x.split('>').map((s) => s.trim()));
  const picked = wanted.length
    ? wanted.map(([from, to]) => sm.transitions.find((t) => t.from === from && t.to === to))
    : sm.transitions;
  const absent = wanted.filter((_, i) => !picked[i]).map((w) => w.join('>'));
  if (absent.length) return miss(`${e.ok.name}.${f.ok.field} has no move ${absent.join(', ')}`);
  const moves = [];
  for (const t of picked) {
    if (!t) continue;
    const op = operationNamed(c, t.operation);
    if (!isOk(op)) return op;
    if (op.ok.kind !== 'command') return miss(`${op.ok.id} is a query; a move needs a command`);
    const roles = [];
    for (const r of csv(t.by)) {
      const role = roleNamed(c, r);
      if (!isOk(role)) return role;
      roles.push(role.ok);
    }
    moves.push({ from: t.from, to: t.to, roles, operation: op.ok.id });
  }
  if (!moves.length) return miss(`${e.ok.name}.${f.ok.field} has no moves`);
  return ok({ kind: 'transition', field: f.ok, moves });
}

const COUNT =
  /^count\s+(\w+)\.(\w+)(?:\s+where\s+(\w+)\s+in\s+(.+?))?\s*(<=|>=|<>|<|>|=)\s*(\d+)$/i;
const LINKED = /^([\w.]+)\s+(not\s+in|in)\s+(.+)$/i;
const ACTOR = /^actor\s+(is-not|is)\s+([\w.]+)$/i;

/** The caller's id is stored in this field: an owner column, or a link to the account table. */
function holdsUser(c: C, end: ContractEntity, r: FieldRef) {
  const f = fieldOf(c, r);
  if (!f) return false;
  if (end.owner.path[0]?.field === f.name && end.owner.via === 'self') return true;
  const target = f.type === 'ref' ? c.entities.find((e) => e.name === f.ref) : undefined;
  return !!target && isAccountTable(target);
}

export function precondition(c: C, line: string): Got<Spec<'precondition'>> {
  const m = /^\s*(\w+)(?:\s+(\w+)>(\w+))?\s*:\s*(.+?)\s*$/.exec(line);
  if (!m) return miss(`"${line.trim()}" is not \`operation [from>to]: test\``);
  const op = operationNamed(c, m[1]!);
  if (!isOk(op)) return op;
  if (op.ok.kind !== 'command')
    return miss(`${op.ok.id} is a query; a precondition guards a command`);
  const move = m[2] ? { from: m[2], to: m[3]! } : null;
  if (
    move &&
    !c.stateMachines.some((s) =>
      s.transitions.some(
        (t) => t.operation === op.ok.id && t.from === move.from && t.to === move.to,
      ),
    )
  )
    return miss(`${op.ok.id} makes no move ${move.from}>${move.to}`);
  const target = c.entities.find((e) => e.name === op.ok.target.entity)!;
  const rest = m[4]!;
  const count = COUNT.exec(rest);
  if (count) {
    const child = entityNamed(c, count[1]!);
    if (!isOk(child)) return child;
    const link = fieldNamed(child.ok, count[2]!);
    if (!isOk(link)) return link;
    if (fieldOf(c, link.ok)?.ref !== target.name)
      return miss(`${child.ok.name}.${link.ok.field} is not a link to ${target.name}`);
    const where = count[3] ? stateWhere(c, child.ok, count[3], csv(count[4]!)) : ok(null);
    if (!isOk(where)) return where;
    const test = {
      form: 'count' as const,
      child: child.ok.name,
      link: link.ok,
      where: where.ok,
      comparator: count[5] as '>=',
      n: Number(count[6]),
    };
    return ok({ kind: 'precondition', operation: op.ok.id, move, test });
  }
  const actor = ACTOR.exec(rest);
  if (actor) {
    const p = pathFrom(c, target, actor[2]!);
    if (!isOk(p)) return p;
    if (!holdsUser(c, p.ok.end, p.ok.field))
      return miss(`${p.ok.end.name}.${p.ok.field.field} does not hold a user`);
    const path = [...p.ok.hops, p.ok.field];
    return ok({
      kind: 'precondition',
      operation: op.ok.id,
      move,
      test: { form: 'actor', path, test: actor[1]!.toLowerCase() as 'is' },
    });
  }
  const linked = LINKED.exec(rest);
  if (!linked) return miss(`"${rest}" is not a count, a linked-row state or an actor test`);
  const p = pathFrom(c, target, linked[1]!);
  if (!isOk(p)) return p;
  if (!p.ok.hops.length) return miss(`"${linked[1]}" does not reach a linked row`);
  const states = stateWhere(c, p.ok.end, p.ok.field.field, csv(linked[3]!));
  if (!isOk(states)) return states;
  const test = {
    form: 'linked' as const,
    path: p.ok.hops,
    field: p.ok.field,
    test: /not/i.test(linked[2]!) ? ('not-in' as const) : ('in' as const),
    values: states.ok.in,
  };
  return ok({ kind: 'precondition', operation: op.ok.id, move, test });
}

export function derived(c: C, line: string): Got<Spec<'derived'>> {
  const m = /^\s*(\w+)\.(\w+)\s*=\s*(.+?)\s*$/.exec(line);
  if (!m) return miss(`"${line.trim()}" is not \`Table.field = source\``);
  const e = entityNamed(c, m[1]!);
  if (!isOk(e)) return e;
  const f = fieldNamed(e.ok, m[2]!);
  if (!isOk(f)) return f;
  if (!NUMERIC.has(fieldOf(c, f.ok)?.type ?? ''))
    return miss(`${e.ok.name}.${f.ok.field} is not a number`);
  const total = /^sum\s+(\w+)\.(\w+)\s+by\s+(\w+)$/i.exec(m[3]!);
  if (total) {
    const child = entityNamed(c, total[1]!);
    if (!isOk(child)) return child;
    const sum = fieldNamed(child.ok, total[2]!);
    const link = fieldNamed(child.ok, total[3]!);
    if (!isOk(sum)) return sum;
    if (!isOk(link)) return link;
    if (fieldOf(c, link.ok)?.ref !== e.ok.name)
      return miss(`${child.ok.name}.${link.ok.field} is not a link to ${e.ok.name}`);
    return ok({
      kind: 'derived',
      field: f.ok,
      from: { as: 'total', child: child.ok.name, link: link.ok, sum: sum.ok },
    });
  }
  const p = pathFrom(c, e.ok, m[3]!);
  if (!isOk(p)) return p;
  if (!p.ok.hops.length) return miss(`"${m[3]}" does not reach a linked row`);
  if (!NUMERIC.has(fieldOf(c, p.ok.field)?.type ?? ''))
    return miss(`${p.ok.end.name}.${p.ok.field.field} is not a number`);
  return ok({
    kind: 'derived',
    field: f.ok,
    from: { as: 'snapshot', path: p.ok.hops, field: p.ok.field },
  });
}
