import type { ContractEntity, QueryPattern, StateMachine } from '@go-ship/schemas';
import { camel, findName, list, snake } from './names';
import { isMiss, resolveColumn, unresolvedIssue } from './resolve';

/* Parses the one-line facts the AI drafts. A line that cannot be used becomes an issue, never a guess. */

export interface Parsed<T> {
  items: T[];
  issues: string[];
}

const names = (es: ContractEntity[]) => es.map((e) => e.name);
/** A field of `e` through the shared resolver (C0 task 2), or undefined. */
const fieldOf = (e: ContractEntity | undefined, f: string) => {
  const r = e && resolveColumn(e, f);
  return r && !isMiss(r) ? r.field : undefined;
};

/** `Booking: customer` · `Payment: via Booking` · `Product: tenant Store` */
export function parseOwnership(lines: string[], entities: ContractEntity[]) {
  const out: Parsed<{ entity: string; via: 'self' | 'relation' | 'tenant'; target: string }> = {
    items: [],
    issues: [],
  };
  for (const line of lines) {
    const m = /^\s*([^:]+):\s*(via|tenant)?\s*(.+?)\s*$/i.exec(line);
    const entity = m && findName(names(entities), m[1]!);
    if (!m || !entity) {
      out.issues.push(`Ownership line not understood: "${line}"`);
      continue;
    }
    const kind = (m[2] ?? '').toLowerCase();
    out.items.push({
      entity,
      via: kind === 'via' ? 'relation' : kind === 'tenant' ? 'tenant' : 'self',
      target: m[3]!,
    });
  }
  return out;
}

/** `Booking.status: pending>confirmed by Admin via confirmBooking; confirmed>cancelled by Traveler via cancelBooking` */
export function parseStateMachine(line: string, entities: ContractEntity[]): Parsed<StateMachine> {
  const m = /^\s*([^.:]+)\.([^:]+):\s*(.+)$/.exec(line);
  const entity = m && findName(names(entities), m[1]!);
  if (!m || !entity) return { items: [], issues: [`State machine not understood: "${line}"`] };
  const field = m[2]!.trim();
  const transitions = m[3]!
    .split(';')
    .map((t) => /^\s*([\w -]+?)\s*>\s*([\w -]+?)\s+by\s+(.+?)\s+via\s+(\w+)\s*$/i.exec(t))
    .filter((x): x is RegExpExecArray => !!x)
    .map((t) => ({
      from: snake(t[1]!),
      to: snake(t[2]!),
      by: t[3]!.trim(),
      operation: camel(t[4]!),
    }));
  const e = entities.find((x) => x.name === entity);
  const enumStates = fieldOf(e, field)?.enumValues ?? [];
  const states = [...new Set([...enumStates, ...transitions.flatMap((t) => [t.from, t.to])])];
  if (!states.length) return { items: [], issues: [`State machine has no states: "${line}"`] };
  return { items: [{ entity, field: snake(field), states, transitions }], issues: [] };
}

/** `Flight: filter origin,destination,departDate; sort price; by searchFlights` */
export function parseQueryPattern(
  line: string,
  entities: ContractEntity[],
  n: number,
): Parsed<QueryPattern> {
  const m = /^\s*([^:]+):\s*(.+)$/.exec(line);
  const entityName = m && findName(names(entities), m[1]!);
  if (!m || !entityName) return { items: [], issues: [`Query pattern not understood: "${line}"`] };
  const e = entities.find((x) => x.name === entityName);
  const part = (key: string) => {
    const hit = m[2]!.split(';').find((p) => p.trim().toLowerCase().startsWith(key));
    return hit ? list(hit.trim().slice(key.length)) : [];
  };
  const issues: string[] = [];
  // Unknown columns are dropped and reported (never guessed): a failed check until fixed.
  const cols = (xs: string[]) =>
    xs.flatMap((x) => {
      const r = resolveColumn(e!, x);
      if (!isMiss(r)) return [r.column];
      issues.push(unresolvedIssue(`query pattern "${line.trim()}"`, r, e!.name));
      return [];
    });
  // `status=live` is a fixed slice of the table (partial index), not a user-chosen filter.
  const filters = part('filter');
  const equal = filters
    .map((x) => /^(\w+)\s*=\s*'?([\w-]+)'?$/.exec(x))
    .filter((x): x is RegExpExecArray => !!x);
  // `ownerId=me` is the signed-in person, not a stored value: whose rows the query returns.
  const me = equal.filter((x) => /^me$/i.test(x[2]!)).map((x) => x[1]!);
  const fixed = equal.filter((x) => !/^me$/i.test(x[2]!));
  // `owner=me` on a table with no owner column of its own: its ownership path (a parent, a shop).
  const byPath = (x: string) => /^owner$/i.test(x) && isMiss(resolveColumn(e!, x));
  const mine = cols(me.filter((x) => !byPath(x)));
  // Totals for a dashboard: `sum totalSar; count; group status` — only real columns of the table.
  const real = (xs: string[]) =>
    xs.map((f) => fieldOf(e, f)?.column).filter((x): x is string => !!x);
  const sum = real(part('sum')).filter((col) =>
    ['money', 'int', 'numeric'].includes(e?.fields.find((f) => f.column === col)?.type ?? ''),
  );
  const count = m[2]!.split(';').some((p) => /^\s*count\b/i.test(p));
  const group = real(part('group'));
  const aggregate = sum.length || count ? { aggregate: { sum, count, group } } : {};
  return {
    items: [
      {
        id: `Q${n}`,
        entity: entityName,
        ...aggregate,
        filter: [...new Set([...mine, ...cols(filters.filter((x) => !x.includes('=')))])],
        ...(me.length ? { mine } : {}),
        where: fixed.flatMap((w) =>
          cols([w[1]!]).map((column) => ({ column, value: snake(w[2]!) })),
        ),
        sort: cols(part('sort')),
        by: camel(part('by')[0] ?? ''),
      },
    ],
    issues,
  };
}

export interface Overlap {
  entity: string;
  resource: string;
  start: string;
  /** Column name for the end; `null` when the table has no end column yet (it is added). */
  end: string | null;
}

/** `none` · `lock:Room` · `unique:Booking(roomId,date)` · `overlap:Booking(barber,startsAt,endsAt)` */
export function parseConcurrency(
  s: string,
  entities: ContractEntity[],
): { locks: string[]; unique: string[]; overlap?: Overlap; issue?: string } | undefined {
  const over = /^overlap:\s*([^(]+)\(([^)]*)\)/i.exec(s.trim());
  if (over) {
    const e = entities.find((x) => x.name === findName(names(entities), over[1]!));
    const [res, start, end] = list(over[2]!);
    if (!e || !res || !start)
      return { locks: [], unique: [], issue: unresolvedIssue(s.trim(), null) };
    const [r, st, en] = [res, start, end].map((x) => (x ? resolveColumn(e, x) : null));
    const miss = [r, st, en].find((x) => x && isMiss(x));
    if (miss && isMiss(miss))
      return { locks: [], unique: [], issue: unresolvedIssue(s.trim(), miss, e.name) };
    const col = (x: typeof r) => (x && !isMiss(x) ? x.column : null);
    return {
      locks: [],
      unique: [],
      overlap: { entity: e.name, resource: col(r)!, start: col(st)!, end: col(en ?? null) },
    };
  }
  const lock = /^lock:\s*(.+)$/i.exec(s.trim());
  if (lock) {
    const e = findName(names(entities), lock[1]!);
    return e ? { locks: [e], unique: [] } : undefined;
  }
  const uniq = /^unique:\s*([^(]+)\(([^)]*)\)/i.exec(s.trim());
  if (uniq) {
    const name = findName(names(entities), uniq[1]!);
    const e = entities.find((x) => x.name === name);
    if (!e) return { locks: [], unique: [], issue: unresolvedIssue(s.trim(), null) };
    const hits = list(uniq[2]!).map((f) => resolveColumn(e, f));
    const miss = hits.find(isMiss);
    if (miss) return { locks: [], unique: [], issue: unresolvedIssue(s.trim(), miss, e.name) };
    return {
      locks: [],
      unique: [`${e.table}(${hits.map((h) => (isMiss(h) ? '' : h.column)).join(',')})`],
    };
  }
  return undefined;
}
