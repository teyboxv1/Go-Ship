import type { CheckTest, ContractEntity, RuleSpec, StateWhere } from '@go-ship/schemas';
import {
  csv,
  entityNamed,
  fieldNamed,
  fieldOf,
  isOk,
  miss,
  ok,
  stateWhere,
  type C,
  type Got,
} from './refs';

/*
 * Database kinds from the draft's one-line spec (C3-A typing; compiled in C3-B):
 *   unique     `Pledge(sapling) where status in active`
 *   check      `Review.score 1..5` · `Sapling.species max 80` · `Order.size in s,m` · `Visit.startsAt < endsAt`
 *   exclusion  `Visit(clinic,startsAt,endsAt) where status in booked,confirmed`
 *   reference  `Booking.flight -> Flight`
 *   immutable  `DocumentVersion` · `DocumentVersion(body) after status in approved`
 */

type Spec<K extends RuleSpec['kind']> = Extract<RuleSpec, { kind: K }>;

const GROUP = /^\s*(\w+)\s*(?:\(([^)]*)\))?\s*(?:(where|after)\s+(\w+)\s+in\s+(.+))?\s*$/i;

/** `Entity(a,b) where f in x,y` → the table, its fields and the state condition. */
function group(c: C, line: string, word: 'where' | 'after') {
  const m = GROUP.exec(line);
  if (!m || (m[3] && m[3].toLowerCase() !== word))
    return miss<never>(`"${line.trim()}" is not \`Table(field,…) ${word} field in state,…\``);
  const e = entityNamed(c, m[1]!);
  if (!isOk(e)) return e;
  const fields = [];
  for (const n of csv(m[2] ?? '')) {
    const f = fieldNamed(e.ok, n);
    if (!isOk(f)) return f;
    fields.push(f.ok);
  }
  let where: StateWhere | null = null;
  if (m[4]) {
    const w = stateWhere(c, e.ok, m[4], csv(m[5] ?? ''));
    if (!isOk(w)) return w;
    where = w.ok;
  }
  return ok({ e: e.ok, fields, where });
}

export function unique(c: C, line: string): Got<Spec<'unique'>> {
  const g = group(c, line, 'where');
  if (!isOk(g)) return g;
  if (!g.ok.fields.length) return miss('a unique rule names no fields');
  return ok({ kind: 'unique', entity: g.ok.e.name, fields: g.ok.fields, where: g.ok.where });
}

export function exclusion(c: C, line: string): Got<Spec<'exclusion'>> {
  const g = group(c, line, 'where');
  if (!isOk(g)) return g;
  const [resource, start, end] = g.ok.fields;
  if (g.ok.fields.length !== 3 || !resource || !start || !end)
    return miss('a no-overlap rule names exactly a resource, a start and an end');
  const times = [start, end].map((r) => fieldOf(c, r)?.type);
  if (times.some((t) => t !== 'timestamptz' && t !== 'date'))
    return miss(`${g.ok.e.name}.${start.field} and .${end.field} must be dates or times`);
  return ok({
    kind: 'exclusion',
    entity: g.ok.e.name,
    resource,
    start,
    end,
    activeWhere: g.ok.where,
  });
}

export function immutable(c: C, line: string): Got<Spec<'immutable'>> {
  const g = group(c, line, 'after');
  if (!isOk(g)) return g;
  return ok({ kind: 'immutable', entity: g.ok.e.name, fields: g.ok.fields, after: g.ok.where });
}

const DOTTED = /^\s*(\w+)\.(\w+)\s+(.+?)\s*$/;

/**
 * A limit as the column stores it. Drafts write money as a person does ("0..1000" dollars, "50.00",
 * like the structure's own checks); the column holds minor units, so 1000 is 100000 there.
 */
const stored = (money: boolean, n: string | undefined): number | null =>
  n ? (money ? Math.round(Number(n) * 100) : Number(n)) : null;

function checkTest(c: C, e: ContractEntity, rest: string, money: boolean): Got<CheckTest> {
  const range = /^(-?\d+(?:\.\d+)?)?\s*\.\.\s*(-?\d+(?:\.\d+)?)?$/.exec(rest);
  if (range && (range[1] || range[2]))
    return ok({
      op: 'range',
      min: stored(money, range[1]),
      max: stored(money, range[2]),
    });
  const len = /^max\s+(\d+)$/i.exec(rest);
  if (len) return ok({ op: 'length', max: Number(len[1]) });
  const inList = /^in\s+(.+)$/i.exec(rest);
  if (inList) return ok({ op: 'in', values: csv(inList[1]!) });
  const cmp = /^(<=|>=|<>|<|>|=)\s*(\w+)$/.exec(rest);
  if (cmp) {
    const other = fieldNamed(e, cmp[2]!);
    if (!isOk(other)) return other;
    return ok({ op: 'compare', comparator: cmp[1] as '<', other: other.ok });
  }
  return miss(`"${rest}" is not \`min..max\`, \`max N\`, \`in a,b\` or \`< field\``);
}

export function check(c: C, line: string): Got<Spec<'check'>> {
  const m = DOTTED.exec(line);
  if (!m) return miss(`"${line.trim()}" is not \`Table.field <test>\``);
  const e = entityNamed(c, m[1]!);
  if (!isOk(e)) return e;
  const f = fieldNamed(e.ok, m[2]!);
  if (!isOk(f)) return f;
  const t = checkTest(c, e.ok, m[3]!, fieldOf(c, f.ok)?.type === 'money');
  return isOk(t) ? ok({ kind: 'check', field: f.ok, test: t.ok }) : t;
}

export function reference(c: C, line: string): Got<Spec<'reference'>> {
  const m = /^\s*(\w+)\.(\w+)\s*->\s*(\w+)\s*$/.exec(line);
  if (!m) return miss(`"${line.trim()}" is not \`Table.field -> Table\``);
  const e = entityNamed(c, m[1]!);
  if (!isOk(e)) return e;
  const f = fieldNamed(e.ok, m[2]!);
  const to = entityNamed(c, m[3]!);
  if (!isOk(f)) return f;
  if (!isOk(to)) return to;
  const field = fieldOf(c, f.ok);
  if (field?.type !== 'ref' || field.ref !== to.ok.name)
    return miss(`${e.ok.name}.${f.ok.field} is not a link to ${to.ok.name}`);
  return ok({ kind: 'reference', from: f.ok, to: to.ok.name });
}
