import type { BackendContractContent, ContractEntity } from '@go-ship/schemas';
import { uniqueColumns } from '../resolve';
import { planInvariants } from './invariants/plan';
import type { Json } from './pgtap-payload';
import { lit, q } from './sql';

/*
 * C3-D1: an allowed create probe must not collide with a fixture row on a unique key (a typed
 * unique rule, a structure unique or a unique field): 23505 would read as "the caller may not",
 * which is not what the probe asks. Its preparation removes the fixture rows that share the
 * probe's values on such a key (rows that point at them first). The probe runs it inside its own
 * undone block (gs_test.probe), so nothing is removed for the next probe, and the shipped SQL is
 * not touched.
 */

type C = BackendContractContent;

const cache = new WeakMap<C, Map<string, string[][]>>();

/** The unique column groups of each table: structure, unique fields and compiled unique rules. */
function groupsOf(c: C): Map<string, string[][]> {
  const known = cache.get(c);
  if (known) return known;
  const out = new Map<string, string[][]>();
  const add = (table: string, g: string[]) => out.set(table, [...(out.get(table) ?? []), g]);
  for (const e of c.entities) {
    for (const g of e.uniques) add(e.table, uniqueColumns(e, g));
    for (const f of e.fields.filter((y) => y.unique && y.column !== 'id')) add(e.table, [f.column]);
  }
  for (const a of planInvariants(c, { all: true }).artifacts)
    if (a.kind === 'unique') add(a.table, a.columns);
  cache.set(c, out);
  return out;
}

/** The statement that clears what the new row's values would collide with, if anything. */
export function collisionPrep(
  c: C,
  e: ContractEntity,
  values: Record<string, Json>,
): string | undefined {
  const conds: string[] = [];
  for (const g of groupsOf(c).get(e.table) ?? []) {
    const named = g.filter((col) => values[col] !== undefined && values[col] !== null);
    if (!named.length) continue;
    conds.push(
      named
        .map((col) => {
          const v = values[col];
          return `${q(col)}::text = ${lit(typeof v === 'string' ? v : JSON.stringify(v))}`;
        })
        .join(' and '),
    );
  }
  if (!conds.length) return undefined;
  return clearing(c, e, `(${[...new Set(conds)].join(') or (')})`, 0).join('; ');
}

/** Deletes rows of `e` matching `where`, rows that point at them first (a restrict key holds). */
function clearing(c: C, e: ContractEntity, where: string, depth: number): string[] {
  const out: string[] = [];
  if (depth < 4)
    for (const x of c.entities)
      for (const f of x.fields.filter((y) => y.ref === e.name && x.name !== e.name))
        out.push(
          ...clearing(
            c,
            x,
            `${q(f.column)} in (select id from public.${q(e.table)} where ${where})`,
            depth + 1,
          ),
        );
  return [...out, `delete from public.${q(e.table)} where ${where}`];
}
