import { lit, q } from '../compile/sql';
import { qt, type Step } from './steps';

/*
 * V1: a link whose delete rule changes (restrict → cascade, say) while it still points at the
 * same table. Every stored row already satisfies the link, so re-adding it with the new rule
 * keeps all data. The link is found in the catalog by its column (its name differs between
 * Postgres's default and older revisions), dropped and added again in one migration.
 * A link that now points at another table stays blocked (column-diff.ts).
 */

export const REF =
  / references (\S+)\(id\) on delete (set null|cascade|restrict|no action|set default)/;

/** Drops the foreign key on `table.column`, whatever its name. */
function dropLink(table: string, column: string): string {
  const t = lit(qt(table));
  return [
    'do $$ declare n text; begin',
    `  select c.conname into n from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)`,
    `   where c.conrelid = ${t}::regclass and c.contype = 'f' and a.attname = ${lit(column)} limit 1;`,
    `  if n is not null then execute format('alter table %s drop constraint %I', ${t}, n); end if;`,
    'end $$;',
  ].join('\n');
}

const addLink = (table: string, column: string, target: string, rule: string) =>
  `alter table ${qt(table)} add constraint ${q(`${table}_${column}_fkey`)} foreign key (${q(column)}) references ${target}(id) on delete ${rule};`;

/** The step for a delete-rule change, or null when the link itself changes (blocked). */
export function deleteRuleStep(table: string, column: string, a: string, b: string): Step | null {
  const ra = REF.exec(a);
  const rb = REF.exec(b);
  if (!ra || !rb || ra[1] !== rb[1] || ra[2] === rb[2]) return null;
  const [, target, from] = ra;
  const to = rb[2]!;
  return {
    kind: 'set-delete-rule',
    table,
    label: `${table}.${column}: when the linked ${target} row is deleted, ${to} (was ${from})`,
    sql: `${dropLink(table, column)}\n${addLink(table, column, target!, to)}`,
    rollback: `${dropLink(table, column)}\n${addLink(table, column, target!, from!)}`,
  };
}
