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
  return {
    items: [
      {
        id: `Q${n}`,
        entity: entityName,
        filter: cols(part('filter')),
        sort: cols(part('sort')),
        by: camel(part('by')[0] ?? ''),
      },
    ],
    issues: [],
  };
}

/** `none` · `lock:Room` · `unique:Booking(roomId,date)` */
export function parseConcurrency(s: string, entities: ContractEntity[]) {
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
