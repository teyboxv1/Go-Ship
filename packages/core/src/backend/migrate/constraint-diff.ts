import type { BackendContractContent, ContractEntity, Exclusion } from '@go-ship/schemas';
import { planIndexes } from '../compile/indexes';
import { checkSql, exclusionSql } from '../compile/integrity-sql';
import { q, uniqueName } from '../compile/sql';
import { dateRange, inclusiveRange, rangeSql } from '../compile/range';
import { uniqueColumns } from '../resolve';
import { guard } from './column-diff';
import { qt, type Step } from './steps';

/*
 * Named rules of a table that exists in both revisions — uniques, checks, no-overlap rules — and
 * the planned indexes. Added ones are checked against existing rows first (the preflight counts
 * them; the delta stops with a message), removed ones are dropped by Go Ship's name only.
 */

type C = Pick<BackendContractContent, 'entities' | 'queryPatterns'>;

const NAME = /constraint "([^"]+)"/;

/** Unique groups and unique columns, by constraint name. */
function uniquesOf(e: ContractEntity): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const f of e.fields.filter((x) => x.unique && x.column !== 'id'))
    out.set(uniqueName(e, [f.column]), [f.column]);
  for (const g of e.uniques) {
    const cols = uniqueColumns(e, g);
    out.set(uniqueName(e, cols), cols);
  }
  return out;
}

const addConstraint = (table: string, name: string, sql: string) =>
  `do $$ begin if not exists (select 1 from pg_constraint where conname = '${name}' and conrelid = '${qt(table)}'::regclass) then\n  ${sql}\nend if; end $$;`;

const dropConstraint = (table: string, name: string) =>
  `alter table ${qt(table)} drop constraint if exists ${q(name)};`;

function overlapCount(e: ContractEntity, x: Exclusion): string {
  const t = qt(e.table);
  const r = (s: string) =>
    rangeSql(
      dateRange(e, x.start),
      `${s}.${q(x.start)}`,
      `${s}.${q(x.end)}`,
      inclusiveRange(e, x.start, x.end),
    );
  const skip =
    x.statusColumn && x.ignoreStatuses.length
      ? ` and a.${q(x.statusColumn)} not in (${x.ignoreStatuses.map((s) => `'${s.replace(/'/g, "''")}'`).join(', ')}) and b.${q(x.statusColumn)} not in (${x.ignoreStatuses.map((s) => `'${s.replace(/'/g, "''")}'`).join(', ')})`
      : '';
  return `select count(*) from ${t} a join ${t} b on a.ctid < b.ctid and a.${q(x.resource)} = b.${q(x.resource)} and ${r('a')} && ${r('b')}${skip}`;
}

export function constraintSteps(a: ContractEntity, b: ContractEntity): Step[] {
  const table = b.table;
  const t = qt(table);
  const steps: Step[] = [];
  const ua = uniquesOf(a);
  const ub = uniquesOf(b);
  for (const [name, cols] of ub)
    if (!ua.has(name)) {
      const list = cols.map(q).join(', ');
      const repeated = `select 1 from ${t} where ${cols.map((c) => `${q(c)} is not null`).join(' and ')} group by ${list} having count(*) > 1`;
      steps.push({
        kind: 'add-unique',
        table,
        label: `${table}: (${cols.join(', ')}) becomes unique`,
        sql: `${guard(`exists (${repeated})`, `Go Ship: ${table} has repeated (${cols.join(', ')}) values; resolve them before this migration (see the preflight).`)}
${addConstraint(table, name, `alter table ${t} add constraint ${q(name)} unique (${list});`)}`,
        preflight: `select count(*) from (${repeated}) d`,
        rollback: dropConstraint(table, name),
      });
    }
  for (const [name, cols] of ua)
    if (!ub.has(name))
      steps.push({
        kind: 'drop-unique',
        table,
        label: `${table}: (${cols.join(', ')}) no longer unique`,
        sql: dropConstraint(table, name),
        kept: 'rows written after the change may repeat these values',
      });
  const ca = new Map(a.checks.map((x) => [NAME.exec(checkSql(a, x))![1]!, checkSql(a, x).trim()]));
  const cb = new Map(b.checks.map((x) => [NAME.exec(checkSql(b, x))![1]!, checkSql(b, x).trim()]));
  for (const [name, sql] of ca)
    if (cb.get(name) !== sql)
      steps.push({
        kind: 'drop-check',
        table,
        label: `${table}: rule ${name} removed${cb.has(name) ? ' (replaced)' : ''}`,
        sql: dropConstraint(table, name),
        kept: 'rows written after the change may break the old rule',
      });
  for (const [name, sql] of cb)
    if (ca.get(name) !== sql) {
      const expr = sql.replace(/^constraint "[^"]+" check /, '');
      steps.push({
        kind: 'add-check',
        table,
        label: `${table}: new rule ${name}`,
        sql: `${guard(`exists (select 1 from ${t} where not ${expr})`, `Go Ship: rows of ${table} break the new rule ${name}; fix them before this migration (see the preflight).`)}\n${addConstraint(table, name, `alter table ${t} add ${sql};`)}`,
        preflight: `select count(*) from ${t} where not ${expr}`,
        rollback: dropConstraint(table, name),
      });
    }
  const xa = new Map(
    a.exclusions.map((x) => [NAME.exec(exclusionSql(a, x))![1]!, exclusionSql(a, x).trim()]),
  );
  for (const x of b.exclusions) {
    const sql = exclusionSql(b, x).trim();
    const name = NAME.exec(sql)![1]!;
    if (xa.get(name) === sql) continue;
    if (xa.has(name))
      steps.push({
        kind: 'drop-exclusion',
        table,
        label: `${table}: no-overlap rule ${name} replaced`,
        sql: dropConstraint(table, name),
        kept: 'the old rule is not restored',
      });
    steps.push({
      kind: 'add-exclusion',
      table,
      label: `${table}: new no-overlap rule ${name}`,
      sql: `${guard(`(${overlapCount(b, x)}) > 0`, `Go Ship: rows of ${table} overlap (${name}); resolve them before this migration (see the preflight).`)}\n${addConstraint(table, name, `alter table ${t} add ${sql};`)}`,
      preflight: overlapCount(b, x),
      rollback: dropConstraint(table, name),
    });
  }
  const xb = new Set(b.exclusions.map((x) => NAME.exec(exclusionSql(b, x))![1]!));
  for (const name of xa.keys())
    if (!xb.has(name))
      steps.push({
        kind: 'drop-exclusion',
        table,
        label: `${table}: no-overlap rule ${name} removed`,
        sql: dropConstraint(table, name),
        kept: 'rows written after the change may overlap',
      });
  return steps;
}

/** Planned and case-insensitive indexes by name (only tables both revisions have). */
function indexesOf(
  c: C,
  tables: Set<string>,
): Map<string, { table: string; sql: string; ci?: string }> {
  const out = new Map<string, { table: string; sql: string; ci?: string }>();
  for (const i of planIndexes(c).indexes)
    if (tables.has(i.table))
      out.set(i.name, { table: i.table, sql: JSON.stringify([i.columns, i.where]) });
  for (const e of c.entities.filter((x) => tables.has(x.table)))
    for (const f of e.fields.filter((x) => x.caseInsensitive))
      out.set(`${e.table}_${f.column}_lower_key`, { table: e.table, sql: 'ci', ci: f.column });
  return out;
}

export function indexSteps(prev: C, next: C, shared: Set<string>): Step[] {
  const a = indexesOf(prev, shared);
  const b = indexesOf(next, shared);
  const steps: Step[] = [];
  for (const [name, x] of a)
    if (b.get(name)?.sql !== x.sql)
      steps.push({
        kind: 'drop-index',
        table: x.table,
        label: `${x.table}: index ${name} removed`,
        sql: `drop index if exists public.${q(name)};`,
        kept: 'not re-created (it only speeds up queries)',
      });
  for (const [name, x] of b)
    if (a.get(name)?.sql !== x.sql)
      steps.push({
        kind: 'add-index',
        table: x.table,
        label: `${x.table}: new index ${name}${x.ci ? ' (unique ignoring case)' : ''}`,
        sql: '', // created by the revision's own SQL, after the columns exist
        preflight: x.ci
          ? `select count(*) from (select 1 from ${qt(x.table)} group by lower(${q(x.ci)}) having count(*) > 1) d`
          : undefined,
        rollback: `drop index if exists public.${q(name)};`,
      });
  return steps;
}
