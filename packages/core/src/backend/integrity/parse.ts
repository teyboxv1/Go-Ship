import type { ColumnCheck, ContractEntity, ContractField, Derived } from '@go-ship/schemas';
import { findName, snake } from '../names';
import { isMiss, resolveColumn, unresolvedIssue } from '../resolve';

/* Parses the AI's one-line database rules. Anything that does not fit the grammar is an issue. */

/** A field of the row through the shared resolver (C0 task 2). */
const fieldOf = (e: ContractEntity, f: string) => {
  const r = resolveColumn(e, f);
  return isMiss(r) ? undefined : r.field;
};

/** A column of the row, including the audit columns every table gets. */
const columnOf = (e: ContractEntity, f: string) => {
  const r = resolveColumn(e, f);
  return isMiss(r) ? undefined : r.column;
};

/** The first name of `names` that is not a column of `e`, as an unresolved-reference issue. */
const missing = (e: ContractEntity, line: string, names: string[]) => {
  const miss = names.map((n) => resolveColumn(e, n)).find(isMiss);
  return miss ? { issue: unresolvedIssue(`check "${line.trim()}"`, miss, e.name) } : null;
};

const entityOf = (entities: ContractEntity[], name: string) =>
  entities.find(
    (e) =>
      e.name ===
      findName(
        entities.map((x) => x.name),
        name.trim(),
      ),
  );

/** Money rules are written in major units (50.00); columns hold minor units (5000). */
const amount = (f: ContractField, n: number) => (f.type === 'money' ? Math.round(n * 100) : n);

/**
 * `OrderLine.quantity: 1..10` · `Product.price: 0.50..50.00` · `Item.stock: >= 0`
 * `Review.text: max 500` · `Ticket.kind: in(adult|child)` · `Booking: startsAt < endsAt`
 */
export function parseCheck(line: string, entities: ContractEntity[], source: string) {
  const cmp = /^\s*([^.:]+):\s*(\w+)\s*(<=|>=|<>|<|>)\s*(\w+)\s*$/.exec(line);
  if (cmp) {
    const e = entityOf(entities, cmp[1]!);
    const a = e && columnOf(e, cmp[2]!);
    const b = e && columnOf(e, cmp[4]!);
    if (e && (!a || !b)) return missing(e, line, [cmp[2]!, cmp[4]!])!;
    if (!e || !a || !b) return { issue: `Check not understood: "${line}"` };
    const check: ColumnCheck = {
      kind: 'compare',
      column: a,
      op: cmp[3] as ColumnCheck['op'],
      other: b,
      source,
    };
    return { entity: e.name, check };
  }
  const m = /^\s*([^.:]+)\.([^:]+):\s*(.+?)\s*$/.exec(line);
  const e = m && entityOf(entities, m[1]!);
  const f = m && e && fieldOf(e, m[2]!);
  if (m && e && !f) return missing(e, line, [m[2]!]) ?? { issue: `Check not understood: "${line}"` };
  if (!m || !e || !f) return { issue: `Check not understood: "${line}"` };
  const rule = m[3]!;
  const range = /^(-?[\d.]+)\s*(?:\.\.|–|-|to)\s*(-?[\d.]+)$/.exec(rule);
  const bound = /^(>=|<=|>|<)\s*(-?[\d.]+)$/.exec(rule);
  const len = /^max\s*(\d+)(\s*(chars?|characters))?$/i.exec(rule);
  const inList = /^in\s*\(([^)]+)\)$/i.exec(rule);
  const base = { column: f.column, source };
  let check: ColumnCheck | null = null;
  if (range)
    check = {
      ...base,
      kind: 'range',
      min: amount(f, Number(range[1])),
      max: amount(f, Number(range[2])),
    };
  else if (bound) {
    const n = amount(f, Number(bound[2]));
    const strict = bound[1]!.length === 1 ? 1 : 0;
    check = bound[1]!.startsWith('>')
      ? { ...base, kind: 'range', min: n + strict }
      : { ...base, kind: 'range', max: n - strict };
  } else if (len) check = { ...base, kind: 'length', max: Number(len[1]) };
  else if (inList)
    check = { ...base, kind: 'in', values: inList[1]!.split('|').map((v) => snake(v)) };
  if (
    !check ||
    (check.kind === 'range' &&
      [check.min, check.max].some((x) => x !== undefined && Number.isNaN(x)))
  )
    return { issue: `Check not understood: "${line}"` };
  return { entity: e.name, check };
}

const FUNCS = new Set(['floor', 'round', 'ceil', 'abs', 'greatest', 'least', 'coalesce']);

/**
 * `Order.starsEarned = floor(total / 100)` → a generated column over this row's columns only
 * (whitelisted: numbers, + - * /, parentheses, a few math functions).
 * `Customer.starBalance = sum(StarTransaction.stars)` / `Post.likes = count(Like)` → trigger-synced.
 */
export function parseDerived(line: string, entities: ContractEntity[]) {
  const m = /^\s*([^.=]+)\.([^=]+?)\s*=\s*(.+?)\s*$/.exec(line);
  const e = m && entityOf(entities, m[1]!);
  const f = m && e && fieldOf(e, m[2]!);
  if (!m || !e || !f) return { issue: `Calculated column not understood: "${line}"` };
  const agg = /^(sum|count)\s*\(\s*([^.)]+)(?:\.([^)]+))?\s*\)$/i.exec(m[3]!);
  if (agg) {
    const child = entityOf(entities, agg[2]!);
    const via = child?.fields.find((x) => x.type === 'ref' && x.ref === e.name);
    const col = agg[3] && child ? fieldOf(child, agg[3]) : undefined;
    const kind = agg[1]!.toLowerCase() as 'sum' | 'count';
    if (!child || !via || (kind === 'sum' && !col))
      return {
        issue: `${e.name}.${f.name}: ${agg[2]} has no link to ${e.name} (or no such column).`,
      };
    const derived: Derived = {
      kind,
      child: child.name,
      via: via.column,
      column: col?.column,
      source: line.trim(),
    };
    return { entity: e.name, field: f.column, derived };
  }
  let ok = true;
  const expr = m[3]!.replace(/[A-Za-z_]\w*/g, (word) => {
    if (FUNCS.has(word.toLowerCase())) return word.toLowerCase();
    const col = fieldOf(e, word);
    if (!col || col.column === f.column) ok = false;
    return col ? `"${col.column}"` : word;
  });
  if (!ok || !/^[\s\d."a-z_+\-*/(),]+$/.test(expr))
    return { issue: `Calculated column uses something other than this row's columns: "${line}"` };
  return {
    entity: e.name,
    field: f.column,
    derived: { kind: 'formula', expr, source: line.trim() } as Derived,
  };
}
