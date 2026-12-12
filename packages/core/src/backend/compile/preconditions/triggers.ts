import { noExecute } from '../helpers-sql';
import { guardFn, trig } from '../invariants/capacity-parts';
import { ident, marker } from '../invariants/names';
import { lit, q } from '../sql';
import type { PreArtifact } from './types';

/*
 * C3-C2 database artifacts (plan §3.3, §8.4, §8.5), shipped only with their operation:
 *  - `_lock` (every stack, counts other than `>`/`>=`): each change of the counted set (insert,
 *    delete, a change of the link or the state) takes the parent row for share, so it waits while
 *    the guarded operation holds that row for update. The operation never waits on a child row,
 *    so the two never deadlock.
 *  - `_api` (Supabase): the guarded write cannot be made through the table API (anon or
 *    authenticated), so the function is the only path and its check cannot be skipped.
 */

type Count = PreArtifact & { test: { form: 'count' } };

export const preNames = (a: PreArtifact) => ({
  lock: ident(`${a.name}_lock`),
  api: ident(`${a.name}_api`),
});

function lockSql(a: Count, supabase: boolean): string[] {
  const t = a.test;
  const n = preNames(a);
  const parent = (rec: 'old' | 'new') =>
    `perform 1 from public.${q(a.table)} where id = ${rec}.${q(t.link)} for share;`;
  const cols = [t.link, ...(t.where ? [t.where.column] : [])].map(q).join(', ');
  return [
    [
      `create or replace function public.${q(n.lock)}() returns trigger`,
      `language plpgsql security definer set search_path = '' as $$`,
      'begin',
      `  if tg_op in ('UPDATE', 'DELETE') then ${parent('old')} end if;`,
      `  if tg_op in ('INSERT', 'UPDATE') then ${parent('new')} end if;`,
      `  if tg_op = 'DELETE' then return old; end if;`,
      '  return new;',
      'end $$;',
    ].join('\n'),
    noExecute(`public.${q(n.lock)}()`, supabase),
    trig(n.lock, n.lock, `before insert or delete or update of ${cols}`, t.child),
  ];
}

function apiSql(a: PreArtifact): string[] {
  const n = preNames(a);
  const tag = marker([a.id]);
  if (a.effect === 'create')
    return [
      guardFn(
        n.api,
        '',
        `${tag}: ${a.table} rows are created only through their operation`,
        '42501',
        'new',
      ),
      noExecute(`public.${q(n.api)}()`, true),
      trig(n.api, n.api, 'before insert', a.table),
    ];
  const m = a.move!;
  const c = q(m.column);
  return [
    guardFn(
      n.api,
      `${m.from === null ? ` and old.${c} is distinct from new.${c}` : ` and old.${c} = ${lit(m.from)}`} and new.${c} = ${lit(m.to)}`,
      `${tag}: ${a.table}.${m.column} moves to ${m.to} only through its operation`,
      '42501',
      'new',
    ),
    noExecute(`public.${q(n.api)}()`, true),
    trig(n.api, n.api, `before update of ${c}`, a.table),
  ];
}

/** The SQL of every database artifact of the compiled preconditions (re-runnable). */
export function preconditionTriggersSql(pre: PreArtifact[], supabase: boolean): string[] {
  return pre.flatMap((a) => {
    const lock = a.test.form === 'count' && a.test.lock === 'parent';
    const api = supabase;
    const tag = lit(marker([a.id]));
    const n = preNames(a);
    const out = [
      ...(lock ? lockSql(a as Count, supabase) : []),
      ...(api ? apiSql(a) : []),
      ...(lock
        ? [
            `comment on function public.${q(n.lock)}() is ${tag};`,
            `comment on trigger ${q(n.lock)} on public.${q((a as Count).test.child)} is ${tag};`,
          ]
        : []),
      ...(api ? [`comment on trigger ${q(n.api)} on public.${q(a.table)} is ${tag};`] : []),
    ];
    return out.length ? [out.join('\n')] : [];
  });
}
