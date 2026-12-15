import type { BackendContractContent } from '@go-ship/schemas';
import type { Identity } from '../compile/identity';
import { orderTables, tableSql } from '../compile/sql';
import { columnChange, guard, type Col } from './column-diff';
import { constraintSteps, indexSteps } from './constraint-diff';
import { supersededChecks } from './superseded-checks';
import { qt, type SchemaDiff, type Step } from './steps';
import { entityColumns } from './structure-sql';

/*
 * The deterministic structure diff of two revisions of one stack (C1 checkpoint C). It returns
 * the supported steps in order (new tables, then column changes, then rules, then indexes) and
 * every change Go Ship does not migrate as a blocked line. Nothing is left out silently: a
 * difference is either a step or a blocked line.
 */

type C = Pick<BackendContractContent, 'entities' | 'queryPatterns'> &
  Partial<BackendContractContent>;

const colsOf = (c: C, e: C['entities'][number], id: Identity): Col[] =>
  entityColumns(c, e, id).map((x) => ({
    ...x,
    field: e.fields.find((f) => f.column === x.column),
  }));

function addColumn(table: string, b: Col): Step | string {
  if (b.field?.derived && b.field.derived.kind !== 'formula')
    return `${table}.${b.column}: new calculated sum/count column on an existing table (its values for existing rows would be wrong)`;
  const t = qt(table);
  const required = b.notNull && !/ default | generated always /.test(b.def);
  return {
    kind: 'add-column',
    table,
    label: `${table}: new column ${b.column} (${b.type}, ${b.notNull ? 'required' : 'optional'})`,
    sql: `${required ? `${guard(`exists (select 1 from ${t})`, `Go Ship: ${table} has rows, and the new required column ${b.column} has no default; this migration only runs on an empty table.`)}\n` : ''}alter table ${t} add column if not exists ${b.def};`,
    preflight: required ? `select count(*) from ${t}` : undefined,
    kept: 'it may hold data',
  };
}

function tableDiff(
  prev: C,
  next: C,
  a: C['entities'][number],
  b: C['entities'][number],
  id: Identity,
): SchemaDiff {
  const ca = colsOf(prev, a, id);
  const cb = colsOf(next, b, id);
  const removed = ca.filter((x) => !cb.some((y) => y.column === x.column));
  const added = cb.filter((x) => !ca.some((y) => y.column === x.column));
  const blocked: string[] = [];
  const steps: Step[] = [];
  for (const x of removed)
    blocked.push(
      added.length
        ? `${b.table}.${x.column}: removed while ${added.map((y) => y.column).join(', ')} ${added.length > 1 ? 'are' : 'is'} added — possibly a rename; Go Ship never guesses a rename`
        : `${b.table}.${x.column}: column removed — a migration never drops data`,
    );
  if (!removed.length)
    for (const x of added) {
      const s = addColumn(b.table, x);
      if (typeof s === 'string') blocked.push(s);
      else steps.push(s);
    }
  for (const y of cb) {
    const x = ca.find((z) => z.column === y.column);
    if (!x) continue;
    const d = columnChange(b.table, x, y);
    steps.push(...d.steps);
    blocked.push(...d.blocked);
  }
  return { steps: [...steps, ...constraintSteps(a, b)], blocked };
}

export function schemaDiff(prev: C, next: C, id: Identity): SchemaDiff {
  const before = new Map(prev.entities.map((e) => [e.table, e]));
  const after = new Set(next.entities.map((e) => e.table));
  const blocked = prev.entities
    .filter((e) => !after.has(e.table))
    .map((e) => `${e.table}: table removed — a migration never drops data`);
  const steps: Step[] = [];
  for (const e of orderTables(next.entities).filter((x) => !before.has(x.table)))
    steps.push({
      kind: 'add-table',
      table: e.table,
      label: `new table ${e.table}`,
      sql: tableSql(next, e, id),
      preflight: `select count(*) from pg_tables where schemaname = 'public' and tablename = '${e.table}'`,
      kept: 'it may hold data',
    });
  for (const b of next.entities) {
    const a = before.get(b.table);
    if (!a) continue;
    const d = tableDiff(prev, next, a, b, id);
    steps.push(...d.steps);
    blocked.push(...d.blocked);
  }
  const shared = new Set(next.entities.map((e) => e.table).filter((t) => before.has(t)));
  return {
    steps: [...steps, ...supersededChecks(prev, next), ...indexSteps(prev, next, shared)],
    blocked,
  };
}
