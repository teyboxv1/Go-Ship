import type { BackendContractContent, ColumnCheck, ContractEntity } from '@go-ship/schemas';
import { copyRow, rowId, USER_A } from './pgtap-fixtures';
import { lit, q } from './sql';
import { ownsItself } from '../resolve';

type C = BackendContractContent;

/** A value that breaks the check (null when this check has no simple counter-example). */
function breaking(e: ContractEntity, c: ColumnCheck): string | null {
  if (c.kind === 'range') return c.min !== undefined ? String(c.min - 1) : String((c.max ?? 0) + 1);
  if (c.kind === 'length') return `repeat('x', ${(c.max ?? 0) + 1})`;
  if (c.kind === 'in') return `'not_allowed'`;
  if (c.kind === 'compare' && (c.op === '<' || c.op === '>')) return q(c.other!);
  return null;
}

/**
 * Tests for the rules the database enforces itself (Phase 2 integrity): every check the
 * contract asked for refuses a breaking value, overlapping bookings are refused while cancelled
 * ones do not block, emails are unique ignoring case, and calculated columns are correct.
 * Go Ship's default text limits are not tested one by one (they are all the same kind).
 */
export function integrityTests(
  c: C,
  ordered: ContractEntity[],
  ids: Map<string, string>,
): string[] {
  const t: string[] = [];
  for (const e of ordered) {
    const id = ids.get(e.name)!;
    const statusChecks: ColumnCheck[] = e.fields
      .filter((f) => f.type === 'enum' && f.enumValues?.length)
      .map((f) => ({ kind: 'in', column: f.column, values: f.enumValues, source: 'status' }));
    for (const chk of [...e.checks.filter((x) => x.source !== 'default'), ...statusChecks]) {
      const bad = breaking(e, chk);
      if (!bad) continue;
      const sql = `update public.${q(e.table)} set ${q(chk.column)} = ${bad} where id = ${lit(id)}`;
      t.push(
        `select throws_ok(${lit(sql)}, '23514', null, ${lit(`${e.table}.${chk.column} refuses a value outside its rule (${chk.kind})`)});`,
      );
    }
    for (const x of e.exclusions) {
      const shift = {
        [x.start]: `${q(x.start)} + interval '30 minutes'`,
        [x.end]: `${q(x.end)} + interval '30 minutes'`,
      };
      const overlap = copyRow(e, id, rowId(ordered.indexOf(e), 3), shift);
      t.push(
        `select throws_ok(${lit(overlap)}, '23P01', null, ${lit(`${e.table}: an overlapping ${x.resource} booking is refused`)});`,
      );
      const status = e.fields.find((f) => f.column === x.statusColumn);
      const active = status?.enumValues?.find((v) => !x.ignoreStatuses.includes(v));
      if (x.statusColumn && x.ignoreStatuses[0] && active) {
        const free = `update public.${q(e.table)} set ${q(x.statusColumn)} = ${lit(x.ignoreStatuses[0])} where id = ${lit(id)}`;
        // The new booking is active; only the old one is cancelled.
        const again = copyRow(e, id, rowId(ordered.indexOf(e), 3), {
          ...shift,
          [x.statusColumn]: lit(active),
        });
        t.push(
          `select lives_ok(${lit(`${free}; ${again}`)}, ${lit(`${e.table}: a ${x.ignoreStatuses[0]} booking frees its time`)});`,
        );
      }
    }
    for (const f of e.fields.filter((x) => x.caseInsensitive)) {
      const newId = ownsItself(e) ? USER_A : rowId(ordered.indexOf(e), 4);
      const dup = copyRow(e, id, newId, { [f.column]: `upper(${q(f.column)})` });
      t.push(
        `select throws_ok(${lit(dup)}, '23505', null, ${lit(`${e.table}.${f.column} is unique ignoring case`)});`,
      );
    }
    for (const f of e.fields.filter((x) => x.derived)) {
      const d = f.derived!;
      if (d.kind === 'formula') {
        t.push(
          `select ok((select attgenerated = 's' from pg_attribute where attrelid = 'public.${e.table}'::regclass and attname = ${lit(f.column)}), ${lit(`${e.table}.${f.column} is calculated by the database`)});`,
        );
        continue;
      }
      const child = c.entities.find((x) => x.name === d.child)!;
      const agg = d.kind === 'sum' ? `coalesce(sum(${q(d.column!)}), 0)` : 'count(*)';
      t.push(
        `select is((select ${q(f.column)}::numeric from public.${q(e.table)} where id = ${lit(id)}), (select ${agg}::numeric from public.${q(child.table)} where ${q(d.via!)} = ${lit(id)}), ${lit(`${e.table}.${f.column} stays in sync with ${child.table}`)});`,
      );
    }
  }
  return t;
}
