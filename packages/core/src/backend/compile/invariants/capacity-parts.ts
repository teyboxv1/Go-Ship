import { lit, q } from '../sql';
import { ident, marker } from './names';
import type { CapacityArtifact, InvArtifact, Where } from './types';

/* Names and building blocks of the C3-C1 capacity triggers (see capacity-sql.ts). */

export type Cap = InvArtifact & CapacityArtifact;

export const capNames = (a: Cap) => ({
  take: ident(`${a.name}_take`),
  api: ident(`${a.name}_api`),
  counter: ident(`${a.name}_counter`),
  counterCheck: 'column' in a.limit ? ident(`${a.parentTable}_${a.limit.column}_range_rule`) : null,
  quantityCheck: a.quantity ? ident(`${a.table}_${a.quantity}_positive_rule`) : null,
});

export const t = (a: Cap) => `public.${q(a.table)}`;
export const p = (a: Cap) => `public.${q(a.parentTable)}`;
export const qty = (a: Cap, rec: 'new' | 'old') => (a.quantity ? `${rec}.${q(a.quantity)}` : '1');
export const isActive = (w: Where | null, rec: string) =>
  w ? `${rec}.${q(w.column)} in (${w.in.map(lit).join(', ')})` : 'true';
export const raise = (a: Cap, text: string, code = '23514') =>
  `raise exception ${lit(`${marker(a.ids)}: ${text}`)} using errcode = '${code}'`;

/** Adds a CHECK once, after an existing-row guard (as C3-B constraints). */
export const checkOnce = (a: Cap, table: string, name: string, expr: string) =>
  `do $goship_inv$ begin
  if not exists (select 1 from pg_constraint where conname = ${lit(name)} and conrelid = 'public.${q(table)}'::regclass) then
    if exists (select 1 from public.${q(table)} where not (${expr})) then
      raise exception ${lit(`Go Ship ${a.ids.join(', ')}: existing ${table} rows break the rule (${expr}); fix them, then run the migration again.`)};
    end if;
    alter table public.${q(table)} add constraint ${q(name)} check (${expr});
  end if;
end $goship_inv$;
comment on constraint ${q(name)} on public.${q(table)} is ${lit(marker(a.ids))};`;

/**
 * Existing databases (plan §9.2): before the trigger first exists, rows already counted mean the
 * counter's meaning is unknown — refuse until the person records a reconciliation. The tables are
 * locked so no row slips in between the check and the trigger (same transaction).
 */
export function preflight(a: Cap): string {
  if (a.model !== 'remaining') return '';
  const n = capNames(a);
  return `do $goship_inv$ begin
  if not exists (select 1 from pg_trigger where tgname = ${lit(n.take)} and tgrelid = '${t(a)}'::regclass) then
    lock table ${p(a)}, ${t(a)} in share row exclusive mode;
    if exists (select 1 from ${t(a)} c where ${isActive(a.active, 'c')})
       and not exists (select 1 from public.goship_reconciliations where artifact = ${lit(a.name)}) then
      raise exception ${lit(`Go Ship ${a.ids.join(', ')}: existing ${a.table} rows already used ${a.parentTable}.${'column' in a.limit ? a.limit.column : ''}, and Go Ship cannot know whether it counts what is left or what there was at the start. Run one of goship/reconcile/${a.name}.*.sql, then run the migration again. Until then this protection is NOT active.`)};
    end if;
  end if;
end $goship_inv$;`;
}

export const guardFn = (name: string, test: string, text: string, code: string, ret: string) =>
  [
    `create or replace function public.${q(name)}() returns trigger`,
    `language plpgsql set search_path = '' as $$`,
    'begin',
    `  if current_user in ('anon', 'authenticated')${test} then`,
    `    raise exception ${lit(text)} using errcode = '${code}';`,
    '  end if;',
    `  return ${ret};`,
    'end $$;',
  ].join('\n');

export const trig = (name: string, fn: string, when: string, table: string) =>
  [
    `drop trigger if exists ${q(name)} on public.${q(table)};`,
    `create trigger ${q(name)} ${when} on public.${q(table)}`,
    `  for each row execute function public.${q(fn)}();`,
  ].join('\n');
