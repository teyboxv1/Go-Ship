import { lit, q } from '../sql';
import { ident } from './names';
import type { CapacityArtifact, InvArtifact } from './types';

/*
 * C3-C1 existing-inventory reconciliation (plan §9.2). A `remaining` counter that existed before
 * its capacity trigger has an unknown meaning: what is left now, or the starting count before the
 * sales the app never subtracted. Go Ship never guesses. The person runs ONE of two scripts; each
 * is explicit (its file name says the choice), deterministic, and idempotent (it records itself
 * once in `goship_reconciliations`; a second run changes nothing). Order rows are never edited.
 */

type Cap = InvArtifact & CapacityArtifact;

/** Where reconciliations are recorded (no API role can read or write it, like the ledger). */
export const reconcileTableSql = (supabase: boolean) =>
  [
    `create table if not exists public.goship_reconciliations (
  artifact text primary key,
  rules text not null,
  mode text not null check (mode in ('remaining-now', 'subtract-sold')),
  recorded_at timestamptz not null default now()
);`,
    supabase
      ? 'alter table public.goship_reconciliations enable row level security;\nrevoke all on public.goship_reconciliations from public, anon, authenticated;'
      : 'revoke all on public.goship_reconciliations from public;',
  ].join('\n');

export const RECONCILE_MODES = ['remaining-now', 'subtract-sold'] as const;
export type ReconcileMode = (typeof RECONCILE_MODES)[number];

export const reconcilePath = (a: InvArtifact, mode: ReconcileMode) =>
  `goship/reconcile/${a.name}.${mode}.sql`;

const sold = (a: Cap) => {
  const qty = a.quantity ? `c.${q(a.quantity)}` : '1';
  const active = a.active
    ? ` where c.${q(a.active.column)} in (${a.active.in.map(lit).join(', ')})`
    : '';
  return `select c.${q(a.link)} as parent, sum(${qty}) as sold from public.${q(a.table)} c${active} group by c.${q(a.link)}`;
};

/** The script for one choice (only for a `remaining` counter). */
export function reconcileSql(a: Cap, mode: ReconcileMode, supabase: boolean): string {
  if (a.model !== 'remaining' || !('column' in a.limit)) return '';
  const c = q(a.limit.column);
  const what = `${a.parentTable}.${a.limit.column}`;
  const take = ident(`${a.name}_take`);
  const subtract =
    mode === 'subtract-sold'
      ? `
  if exists (select 1 from public.${q(a.parentTable)} p join (${sold(a)}) s on s.parent = p.id where p.${c} < s.sold) then
    raise exception 'Go Ship ${a.ids.join(', ')}: subtracting past ${a.table} rows would take ${what} below 0 for: %. Fix those counts, then run this again.',
      (select string_agg(p.id::text, ', ' order by p.id) from public.${q(a.parentTable)} p join (${sold(a)}) s on s.parent = p.id where p.${c} < s.sold);
  end if;
  update public.${q(a.parentTable)} p set ${c} = p.${c} - s.sold from (${sold(a)}) s where s.parent = p.id;`
      : '';
  return `-- Go Ship ${a.ids.join(', ')}: reconcile ${what} before stock protection is turned on.
-- Your choice in this file: ${mode === 'remaining-now' ? `${what} already counts what is LEFT now (nothing changes).` : `${what} was the STARTING count: past ${a.table} rows are subtracted once.`}
-- Run it once, as the database owner, then run the migration again. Running it twice changes nothing.
-- It never edits ${a.table} rows.
begin;
${reconcileTableSql(supabase)}
lock table public.${q(a.parentTable)}, public.${q(a.table)} in share row exclusive mode;
do $goship$ begin
  if exists (select 1 from pg_trigger where tgname = ${lit(take)} and tgrelid = 'public.${q(a.table)}'::regclass) then
    raise exception 'Go Ship ${a.ids.join(', ')}: the protection is already active; reconciling now would count rows twice.';
  end if;
  if exists (select 1 from public.goship_reconciliations where artifact = ${lit(a.name)}) then
    raise notice 'Go Ship: ${what} was already reconciled (%); nothing changed.', (select mode from public.goship_reconciliations where artifact = ${lit(a.name)});
    return;
  end if;${subtract}
  insert into public.goship_reconciliations (artifact, rules, mode) values (${lit(a.name)}, ${lit(a.ids.join(' '))}, ${lit(mode)});
end $goship$;
commit;
`;
}
