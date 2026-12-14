import type { ContractField } from '@go-ship/schemas';
import { lit, q } from '../compile/sql';
import { deleteRuleStep, REF } from './delete-rule';
import { qt, type SchemaDiff, type Step } from './steps';
import type { ExpectedColumn } from './structure-sql';

/*
 * The change of one column that exists in both revisions. Supported: nullability, the default,
 * status values added, a link's delete rule (V1, delete-rule.ts). Anything else that changes the
 * definition (type, link target, calculated column, values removed, or any difference Go Ship
 * does not recognise) is blocked.
 */

export type Col = ExpectedColumn & { field?: ContractField };

const DEFAULT = / default ('(?:[^']|'')*'|[\w.]+\(\)|[\w.]+)/;
const VALUES_CHECK = / check \("[^"]+" in \((?:'(?:[^']|'')*'(?:, )?)*\)\)/;

const defaultOf = (def: string) => DEFAULT.exec(def)?.[1];
const normal = (def: string) =>
  def
    .replace(DEFAULT, '')
    .replace(' not null', '')
    .replace(' unique', '')
    .replace(VALUES_CHECK, '')
    .replace(REF, ' references $1(id)');

/** Plpgsql guard run through EXECUTE: stops the migration with a clear message. */
export const guard = (cond: string, message: string) =>
  `do $$ begin if ${cond} then raise exception ${lit(message)}; end if; end $$;`;

function blockers(table: string, a: Col, b: Col): string[] {
  const at = `${table}.${b.column}`;
  const out: string[] = [];
  if (a.type !== b.type) out.push(`${at}: type changes from ${a.type} to ${b.type}`);
  if (JSON.stringify(a.field?.derived ?? null) !== JSON.stringify(b.field?.derived ?? null))
    out.push(`${at}: calculated column changes`);
  const ra = REF.exec(a.def);
  const rb = REF.exec(b.def);
  if (ra?.[1] !== rb?.[1] || !ra !== !rb)
    out.push(
      `${at}: link target changes (${ra?.slice(1).join(' ') ?? 'none'} → ${rb?.slice(1).join(' ') ?? 'none'})`,
    );
  const va = a.field?.enumValues ?? [];
  const vb = b.field?.enumValues ?? [];
  const removed = va.filter((v) => !vb.includes(v));
  if (removed.length) out.push(`${at}: status values removed (${removed.join(', ')})`);
  if (!out.length && normal(a.def) !== normal(b.def))
    out.push(
      `${at}: definition changes in a way Go Ship does not migrate (\`${a.def}\` → \`${b.def}\`)`,
    );
  return out;
}

export function columnChange(table: string, a: Col, b: Col): SchemaDiff {
  if (a.def === b.def) return { steps: [], blocked: [] };
  const blocked = blockers(table, a, b);
  if (blocked.length) return { steps: [], blocked };
  const t = qt(table);
  const col = q(b.column);
  const steps: Step[] = [];
  const va = a.field?.enumValues ?? [];
  const vb = b.field?.enumValues ?? [];
  if (va.join('|') !== vb.join('|')) {
    const name = q(`${table}_${b.column}_check`);
    steps.push({
      kind: 'widen-values',
      table,
      label: `${table}.${b.column}: allowed values become ${vb.join(', ')}`,
      sql: `alter table ${t} drop constraint if exists ${name};\nalter table ${t} add constraint ${name} check (${col} in (${vb.map(lit).join(', ')}));`,
      kept: 'a narrower list would reject rows that already use the new values',
    });
  }
  const rule = deleteRuleStep(table, b.column, a.def, b.def);
  if (rule) steps.push(rule);
  const da = defaultOf(a.def);
  const db = defaultOf(b.def);
  if (da !== db)
    steps.push({
      kind: 'set-default',
      table,
      label: `${table}.${b.column}: default ${db ?? 'removed'}`,
      sql: `alter table ${t} alter column ${col} ${db ? `set default ${db}` : 'drop default'};`,
      rollback: `alter table ${t} alter column ${col} ${da ? `set default ${da}` : 'drop default'};`,
    });
  if (!a.notNull && b.notNull)
    steps.push({
      kind: 'set-not-null',
      table,
      label: `${table}.${b.column}: becomes required`,
      sql: `${guard(`exists (select 1 from ${t} where ${col} is null)`, `Go Ship: ${table}.${b.column} has empty values; fill them before this migration (see the preflight).`)}\nalter table ${t} alter column ${col} set not null;`,
      preflight: `select count(*) from ${t} where ${col} is null`,
      rollback: `alter table ${t} alter column ${col} drop not null;`,
    });
  if (a.notNull && !b.notNull)
    steps.push({
      kind: 'drop-not-null',
      table,
      label: `${table}.${b.column}: becomes optional`,
      sql: `alter table ${t} alter column ${col} drop not null;`,
      kept: 'rows written after the change may leave it empty',
    });
  return { steps, blocked: [] };
}
