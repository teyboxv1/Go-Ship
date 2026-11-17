import type { BackendContractContent, ContractEntity, ContractField } from '@go-ship/schemas';
import { planIndexes } from './indexes';

type C = Pick<BackendContractContent, 'entities' | 'queryPatterns'>;

export const q = (id: string) => `"${id.replace(/"/g, '""')}"`;
export const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
export const enumType = (e: ContractEntity, f: ContractField) => `${e.table}_${f.column}`;

const tableOf = (c: C, entity: string) => c.entities.find((e) => e.name === entity)?.table;

/** Column definition. Money is bigint minor units with a non-negative check. */
function columnSql(c: C, e: ContractEntity, f: ContractField): string {
  if (f.column === 'id')
    return e.owner.via === 'self' && e.owner.path === `${e.table}.id`
      ? '  id uuid primary key default auth.uid() references auth.users(id) on delete cascade'
      : '  id uuid primary key default gen_random_uuid()';
  const notNull = f.nullable ? '' : ' not null';
  const unique = f.unique ? ' unique' : '';
  const type: Record<ContractField['type'], string> = {
    uuid: 'uuid',
    text: 'text',
    int: 'integer',
    numeric: 'numeric',
    money: 'bigint',
    bool: 'boolean',
    date: 'date',
    timestamptz: 'timestamptz',
    enum: `public.${enumType(e, f)}`,
    jsonb: 'jsonb',
    ref: 'uuid',
  };
  let sql = `  ${q(f.column)} ${type[f.type]}${notNull}${unique}`;
  if (f.type === 'enum' && f.enumValues?.length && !f.nullable)
    sql += ` default ${lit(f.enumValues[0]!)}`;
  if (f.type === 'bool' && !f.nullable) sql += ' default false';
  if (f.type === 'money') sql += ` check (${q(f.column)} >= 0)`;
  if (f.type === 'ref' && f.ref) {
    const t = tableOf(c, f.ref);
    if (t) sql += ` references public.${q(t)}(id) on delete ${f.onDelete ?? 'restrict'}`;
  } else if (f.type === 'uuid' && /auth user id/i.test(f.notes)) {
    sql += ' default auth.uid() references auth.users(id) on delete set null';
  }
  return sql;
}

/** Parents before children; a cycle keeps the original order (Postgres then needs a later FK). */
export function orderTables(entities: ContractEntity[]): ContractEntity[] {
  const done = new Set<string>();
  const out: ContractEntity[] = [];
  const visit = (e: ContractEntity, path: Set<string>) => {
    if (done.has(e.name) || path.has(e.name)) return;
    path.add(e.name);
    for (const f of e.fields.filter((x) => x.type === 'ref' && x.ref !== e.name)) {
      const p = entities.find((x) => x.name === f.ref);
      if (p) visit(p, path);
    }
    done.add(e.name);
    out.push(e);
  };
  for (const e of entities) visit(e, new Set());
  return out;
}

function enums(c: C): string[] {
  return c.entities.flatMap((e) =>
    e.fields
      .filter((f) => f.type === 'enum' && f.enumValues?.length)
      .map(
        (f) =>
          `do $$ begin\n  create type public.${enumType(e, f)} as enum (${f.enumValues!.map(lit).join(', ')});\nexception when duplicate_object then null;\nend $$;`,
      ),
  );
}

function table(c: C, e: ContractEntity): string {
  const cols = e.fields.map((f) => columnSql(c, e, f));
  // Audit columns, unless the table already has a column of that name.
  const has = (col: string) => e.fields.some((f) => f.column === col);
  if (e.audit && !has('created_at')) cols.push('  created_at timestamptz not null default now()');
  if (e.audit && !has('updated_at')) cols.push('  updated_at timestamptz not null default now()');
  if (e.softDelete) cols.push('  deleted_at timestamptz');
  for (const u of e.uniques)
    cols.push(`  constraint ${q(`${e.table}_${u.join('_')}_key`)} unique (${u.map(q).join(', ')})`);
  for (const [n, chk] of e.checks.entries())
    cols.push(`  constraint ${q(`${e.table}_check_${n + 1}`)} check (${chk})`);
  const comment = e.description
    ? `comment on table public.${q(e.table)} is ${lit(e.description)};`
    : '';
  return [`create table if not exists public.${q(e.table)} (\n${cols.join(',\n')}\n);`, comment]
    .filter(Boolean)
    .join('\n');
}

const UPDATED_AT = `create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;`;

/**
 * The schema part of the migration: enums, tables (parents first), unique groups, checks,
 * planned indexes and updated_at triggers. Every statement is safe to run twice.
 */
export function schemaSql(c: C): string {
  const ordered = orderTables(c.entities);
  const { indexes } = planIndexes(c);
  const audited = ordered.filter((e) => e.audit);
  return [
    '-- Tables, constraints and indexes (compiled by Go Ship from the Backend Contract).',
    ...enums(c),
    ...ordered.map((e) => table(c, e)),
    ...indexes.map(
      (i) =>
        `create index if not exists ${q(`${i.table}_${i.columns.join('_')}_idx`)} on public.${q(i.table)} (${i.columns.map(q).join(', ')}); -- ${i.reason}`,
    ),
    ...(audited.length ? [UPDATED_AT] : []),
    ...audited.map(
      (e) =>
        `drop trigger if exists ${q(`${e.table}_updated_at`)} on public.${q(e.table)};\ncreate trigger ${q(`${e.table}_updated_at`)} before update on public.${q(e.table)}\n  for each row execute function public.set_updated_at();`,
    ),
  ].join('\n\n');
}
