import type { BackendContractContent, ContractEntity } from '@go-ship/schemas';
import type { Identity } from '../compile/identity';
import { columnSql, extraColumns, lit } from '../compile/sql';

/*
 * The columns a revision's tables must have, as the database reports them (pg_attribute): used to
 * check a database after every migration, to adopt a database built before C, and by the
 * read-only installed-state inspection. Never a guess: a column is there with its type and
 * nullability, or the check says what differs.
 */

type C = Pick<BackendContractContent, 'entities' | 'queryPatterns'>;

export interface ExpectedColumn {
  table: string;
  column: string;
  /** As `format_type` prints it. */
  type: string;
  notNull: boolean;
  /** The column definition Go Ship generates. */
  def: string;
}

const PG_TYPE: Record<string, string> = {
  timestamptz: 'timestamp with time zone',
  int: 'integer',
  bool: 'boolean',
};

/** Name, type and nullability of one generated column definition. */
export function parseColumn(def: string): { column: string; type: string; notNull: boolean } {
  const m = /^\s*"?([^"\s]+)"?\s+(\w+)/.exec(def);
  const raw = m?.[2] ?? '';
  return {
    column: m?.[1] ?? '',
    type: PG_TYPE[raw] ?? raw,
    notNull: / not null|primary key/.test(def),
  };
}

export function entityColumns(c: C, e: ContractEntity, id: Identity): ExpectedColumn[] {
  const defs = [...e.fields.map((f) => columnSql(c, e, f, id)), ...extraColumns(e)];
  return defs.map((d) => ({ table: e.table, ...parseColumn(d), def: d.trim() }));
}

export const expectedColumns = (c: C, id: Identity) =>
  c.entities.flatMap((e) => entityColumns(c, e, id));

const row = (x: ExpectedColumn) =>
  `(${lit(x.table)}, ${lit(x.column)}, ${lit(x.type)}, ${x.notNull})`;

const JOIN = `left join pg_attribute a
         on a.attrelid = to_regclass('public.' || quote_ident(e.tbl))
        and a.attname = e.col and a.attnum > 0 and not a.attisdropped`;

/**
 * Plpgsql (inside a block that declares `r record`): raises on the first table or column of the
 * revision that is missing or has another type or nullability.
 */
export function assertStructureSql(cols: ExpectedColumn[], label: string): string {
  if (!cols.length) return '  null;';
  return `  for r in select e.tbl, e.col, e.typ, e.required, format_type(a.atttypid, a.atttypmod) as found, a.attnotnull as found_notnull
             from (values ${cols.map(row).join(',\n                     ')}) as e(tbl, col, typ, required)
             ${JOIN}
            where a.attname is null or format_type(a.atttypid, a.atttypmod) <> e.typ or a.attnotnull <> e.required
  loop
    raise exception '${label}: column %.% should be % (%), the database has %', r.tbl, r.col, r.typ,
      case when r.required then 'not null' else 'nullable' end,
      coalesce(r.found || case when r.found_notnull then ' not null' else ' nullable' end, 'no such column');
  end loop;`;
}

/** Read-only: for each revision, how many of its columns are missing or different. */
export function structureMatchSql(revisions: Array<{ revision: number; cols: ExpectedColumn[] }>) {
  const rows = revisions.flatMap((r) => r.cols.map((x) => `(${r.revision}, ${row(x).slice(1)}`));
  if (!rows.length) return "select 'no recorded revision' as note;";
  return `select e.revision,
       count(*) as columns_expected,
       count(*) filter (where a.attname is null) as missing,
       count(*) filter (where a.attname is not null and (format_type(a.atttypid, a.atttypmod) <> e.typ or a.attnotnull <> e.required)) as different
  from (values ${rows.join(',\n               ')}) as e(revision, tbl, col, typ, required)
  ${JOIN}
 group by e.revision
 order by e.revision;`;
}
