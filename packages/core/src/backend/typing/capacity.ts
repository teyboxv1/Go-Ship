import type { CapacityLimit, RuleSpec, StateWhere } from '@go-ship/schemas';
import {
  csv,
  entityNamed,
  fieldNamed,
  fieldOf,
  isOk,
  miss,
  ok,
  operationNamed,
  stateWhere,
  type C,
  type Got,
} from './refs';

/*
 * Capacity (plan §10.1), from the draft's one-line spec:
 *   `Booking per flight limit Flight.seatsLeft remaining via createBooking`
 *   `Seat per session limit 20 total active status in taken release taken>released via takeSeat`
 * Grammar: `<Counted> per <link> limit <Parent.field | N> <total | remaining>
 *   [quantity <field>] [active <field> in a,b] [release from>to, …] via <op>, …`
 * The model (total or remaining) is always stated; Go Ship never guesses it from a column name.
 */

type Spec = Extract<RuleSpec, { kind: 'capacity' }>;

const LINE =
  /^\s*(\w+)\s+per\s+(\w+)\s+limit\s+([\w.]+)\s+(total|remaining)(?:\s+quantity\s+(\w+))?(?:\s+active\s+(\w+)\s+in\s+([\w,\s-]+?))?(?:\s+release\s+([\w>,\s-]+?))?\s+via\s+(.+?)\s*$/i;

/** Moves of the counted row's state field that take it out of the active states. */
function leavingMoves(c: C, active: StateWhere) {
  const sm = c.stateMachines.find(
    (s) =>
      s.entity === active.field.entity &&
      (s.field === active.field.field || s.field === fieldOf(c, active.field)?.column),
  );
  return (sm?.transitions ?? []).filter(
    (t) => active.in.includes(t.from) && !active.in.includes(t.to),
  );
}

export function capacity(c: C, line: string): Got<Spec> {
  const m = LINE.exec(line);
  if (!m)
    return miss(
      `"${line.trim()}" is not \`Counted per link limit Parent.field|N total|remaining … via operation\``,
    );
  const counted = entityNamed(c, m[1]!);
  if (!isOk(counted)) return counted;
  const parent = fieldNamed(counted.ok, m[2]!);
  if (!isOk(parent)) return parent;
  const parentTable = fieldOf(c, parent.ok)?.ref;
  if (!parentTable)
    return miss(`${counted.ok.name}.${parent.ok.field} is not a link to a parent row`);
  const model = m[4]!.toLowerCase() as CapacityLimit['model'];
  let limit: CapacityLimit;
  if (/^\d+$/.test(m[3]!)) {
    if (model === 'remaining') return miss('a constant limit cannot be a remaining counter');
    limit = { model, source: { from: 'const', value: Number(m[3]) } };
  } else {
    const [t, f] = m[3]!.split('.');
    const pe = entityNamed(c, t ?? '');
    if (!isOk(pe)) return pe;
    if (pe.ok.name !== parentTable) return miss(`the limit must be a field of ${parentTable}`);
    const lf = fieldNamed(pe.ok, f ?? '');
    if (!isOk(lf)) return lf;
    if (fieldOf(c, lf.ok)?.type !== 'int')
      return miss(`${pe.ok.name}.${lf.ok.field} is not a whole number`);
    limit = { model, source: { from: 'field', field: lf.ok } };
  }
  let quantity: Spec['quantity'] = { from: 'const', value: 1 };
  if (m[5]) {
    const q = fieldNamed(counted.ok, m[5]);
    if (!isOk(q)) return q;
    if (fieldOf(c, q.ok)?.type !== 'int')
      return miss(`${counted.ok.name}.${q.ok.field} is not a whole number`);
    quantity = { from: 'field', field: q.ok };
  }
  const active = m[6] ? stateWhere(c, counted.ok, m[6], csv(m[7]!)) : ok(null);
  if (!isOk(active)) return active;
  const releasedBy = csv(m[8] ?? '').map((x) => {
    const [from, to] = x.split('>').map((s) => s.trim());
    return { from: from ?? '', to: to ?? '' };
  });
  if (active.ok) {
    const leaving = leavingMoves(c, active.ok);
    const bad = releasedBy.filter((r) => !leaving.some((t) => t.from === r.from && t.to === r.to));
    if (bad.length)
      return miss(
        `${bad.map((r) => `${r.from}>${r.to}`).join(', ')} does not leave the active states`,
      );
    const unpaid = leaving.filter(
      (t) => !releasedBy.some((r) => r.from === t.from && r.to === t.to),
    );
    if (model === 'remaining' && unpaid.length)
      return miss(
        `moving ${unpaid.map((t) => `${t.from}>${t.to}`).join(', ')} must give the capacity back (list it under release)`,
      );
  } else if (releasedBy.length) return miss('release moves need an active state list');
  const operations = [];
  for (const name of csv(m[9]!)) {
    const op = operationNamed(c, name);
    if (!isOk(op)) return op;
    if (
      op.ok.kind !== 'command' ||
      ![op.ok.target.entity, ...op.ok.entities].includes(counted.ok.name)
    )
      return miss(`${op.ok.id} does not write ${counted.ok.name}`);
    operations.push(op.ok.id);
  }
  return ok({
    kind: 'capacity',
    counted: counted.ok.name,
    parent: parent.ok,
    limit,
    quantity,
    active: active.ok,
    releasedBy,
    operations,
  });
}
