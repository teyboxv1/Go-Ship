import type { ContractEntity, QueryPattern, StateMachine } from '@go-ship/schemas';
import { camel, findName, list, snake } from './names';

/* Parses the one-line facts the AI drafts. A line that cannot be used becomes an issue, never a guess. */

export interface Parsed<T> {
  items: T[];
  issues: string[];
}

const names = (es: ContractEntity[]) => es.map((e) => e.name);
const fieldOf = (e: ContractEntity | undefined, f: string) =>
  e?.fields.find((x) => x.name.toLowerCase() === f.toLowerCase() || x.column === snake(f));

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
  const cols = (xs: string[]) =>
    xs
      .map((x) => x.replace(/\s+(asc|desc)$/i, '').trim())
      .map((f) => fieldOf(e, f)?.column ?? snake(f));
  // `status=live` is a fixed slice of the table (partial index), not a user-chosen filter.
  const filters = part('filter');
  const fixed = filters
    .map((x) => /^(\w+)\s*=\s*'?([\w-]+)'?$/.exec(x))
    .filter((x): x is RegExpExecArray => !!x);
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
        filter: cols(filters.filter((x) => !x.includes('='))),
        where: fixed.map((w) => ({
          column: fieldOf(e, w[1]!)?.column ?? snake(w[1]!),
          value: snake(w[2]!),
        })),
        sort: cols(part('sort')),
        by: camel(part('by')[0] ?? ''),
      },
    ],
    issues: [],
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
): { locks: string[]; unique: string[]; overlap?: Overlap } | undefined {
  const over = /^overlap:\s*([^(]+)\(([^)]*)\)/i.exec(s.trim());
  if (over) {
    const e = entities.find((x) => x.name === findName(names(entities), over[1]!));
    const [res, start, end] = list(over[2]!);
    const r = e && res ? fieldOf(e, res) : undefined;
    const st = e && start ? fieldOf(e, start) : undefined;
    if (!e || !r || !st) return undefined;
    const en = end ? fieldOf(e, end) : undefined;
    return {
      locks: [],
      unique: [],
      overlap: { entity: e.name, resource: r.column, start: st.column, end: en?.column ?? null },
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
    if (!e) return undefined;
    const cols = list(uniq[2]!).map((f) => fieldOf(e, f)?.column ?? snake(f));
    return { locks: [], unique: [`${e.table}(${cols.join(',')})`] };
  }
  return undefined;
}
