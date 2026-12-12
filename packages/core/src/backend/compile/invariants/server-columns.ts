import { invariantPlan } from './plan';

type C = Parameters<typeof invariantPlan>[0];

/*
 * C3-C1 (plan §9.1): columns only the server writes once their rule ships — a capacity counter
 * and a derived value. They leave the Supabase API roles' insert and update column grants (this
 * only narrows grants); their triggers refuse a change by an API role on every path anyway.
 */
/** The capacity counters (`remaining` model) of `table` that a shipped trigger takes from. */
export function capacityCounters(c: C, table: string): string[] {
  return invariantPlan(c).artifacts.flatMap((a) =>
    a.kind === 'capacity' &&
    a.model === 'remaining' &&
    a.parentTable === table &&
    'column' in a.limit
      ? [a.limit.column]
      : [],
  );
}

export function serverControlledColumns(c: C, table: string): Set<string> {
  const out = new Set<string>();
  for (const a of invariantPlan(c).artifacts) {
    if (
      a.kind === 'capacity' &&
      a.model === 'remaining' &&
      a.parentTable === table &&
      'column' in a.limit
    )
      out.add(a.limit.column);
    if (a.kind === 'derived' && a.table === table) out.add(a.column);
  }
  return out;
}
