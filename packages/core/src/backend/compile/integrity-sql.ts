import type {
  BackendContractContent,
  ColumnCheck,
  ContractEntity,
  Exclusion,
} from '@go-ship/schemas';
import { noExecute } from './helpers-sql';
import type { Identity } from './identity';
import { dateRange, inclusiveRange, rangeSql } from './range';

const q = (id: string) => `"${id.replace(/"/g, '""')}"`;
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** A column rule as a named CHECK constraint (names are stable, so tests can find them). */
export function checkSql(e: ContractEntity, c: ColumnCheck): string {
  const col = q(c.column);
  const name = q(`${e.table}_${c.column}_${c.kind}${c.other ? `_${c.other}` : ''}`);
  const body =
    c.kind === 'range'
      ? [
          c.min !== undefined ? `${col} >= ${c.min}` : '',
          c.max !== undefined ? `${col} <= ${c.max}` : '',
        ]
          .filter(Boolean)
          .join(' and ')
      : c.kind === 'length'
        ? `char_length(${col}) <= ${c.max}`
        : c.kind === 'in'
          ? `${col} in (${(c.values ?? []).map(lit).join(', ')})`
          : `${col} ${c.op} ${q(c.other!)}`;
  return `  constraint ${name} check (${body || 'true'})`;
}

export const exclusionName = (e: ContractEntity, x: Exclusion) =>
  `${e.table}_${x.resource}_${x.start}_no_overlap`;

/** No overlapping time ranges for the same resource; cancelled-like rows do not count. */
export function exclusionSql(e: ContractEntity, x: Exclusion): string {
  const where =
    x.statusColumn && x.ignoreStatuses.length
      ? ` where (${q(x.statusColumn)} not in (${x.ignoreStatuses.map(lit).join(', ')}))`
      : '';
  return `  constraint ${q(exclusionName(e, x))} exclude using gist (${q(x.resource)} with =, ${rangeSql(dateRange(e, x.start), q(x.start), q(x.end), inclusiveRange(e, x.start, x.end))} with &&)${where}`;
}

/** Unique ignoring case (emails): `Ali@x.com` and `ali@x.com` are the same person. */
export function caseInsensitiveIndexes(c: Pick<BackendContractContent, 'entities'>): string[] {
  return c.entities.flatMap((e) =>
    e.fields
      .filter((f) => f.caseInsensitive)
      .map(
        (f) =>
          `create unique index if not exists ${q(`${e.table}_${f.column}_lower_key`)} on public.${q(e.table)} (lower(${q(f.column)}));`,
      ),
  );
}

/**
 * sum/count columns stay correct: after any insert, update or delete on the child table, the
 * parent's column is recomputed. Runs as definer because users cannot write calculated columns.
 */
export function aggregateTriggers(
  c: Pick<BackendContractContent, 'entities'>,
  id: Identity,
): string[] {
  // Supabase API roles exist only there: an own server has no `anon` / `authenticated`.
  const supabase = id.users === 'auth.users';
  return c.entities.flatMap((parent) =>
    parent.fields
      .filter((f) => f.derived && f.derived.kind !== 'formula')
      .flatMap((f) => {
        const d = f.derived!;
        const child = c.entities.find((x) => x.name === d.child);
        if (!child || !d.via) return [];
        const fn = q(`sync_${parent.table}_${f.column}`);
        const value = d.kind === 'sum' ? `coalesce(sum(c.${q(d.column!)}), 0)` : 'count(*)';
        const via = q(d.via);
        return [
          [
            `-- ${parent.table}.${f.column} = ${d.source}`,
            `create or replace function public.${fn}() returns trigger`,
            `language plpgsql security definer set search_path = '' as $$`,
            `begin`,
            `  update public.${q(parent.table)} p set ${q(f.column)} = (`,
            `    select ${value} from public.${q(child.table)} c where c.${via} = p.id)`,
            `   where p.id in (case when tg_op <> 'INSERT' then old.${via} end, case when tg_op <> 'DELETE' then new.${via} end);`,
            `  return null;`,
            `end $$;`,
            noExecute(`public.${fn}()`, supabase),
            `drop trigger if exists ${fn} on public.${q(child.table)};`,
            `create trigger ${fn} after insert or update or delete on public.${q(child.table)}`,
            `  for each row execute function public.${fn}();`,
          ].join('\n'),
        ];
      }),
  );
}
