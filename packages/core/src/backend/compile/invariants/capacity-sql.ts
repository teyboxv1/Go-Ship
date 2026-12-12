import { noExecute } from '../helpers-sql';
import { lit, q } from '../sql';
import {
  capNames,
  checkOnce,
  guardFn,
  isActive,
  p,
  preflight,
  qty,
  raise,
  t,
  trig,
  type Cap,
} from './capacity-parts';
import { marker } from './names';
import { reconcileTableSql } from './reconcile';

export { capNames, type Cap };

/*
 * C3-C1 capacity triggers (plan §3.2, §9.1). One trigger on the counted table enforces the limit
 * for every path that writes it — a Go Ship function, a runtime, a cascade, a hand-written route:
 * - `remaining`: ONE atomic statement takes the quantity from the parent's counter only while
 *   enough is left (`counter >= q`); it never reads the counter into a variable, so two callers
 *   cannot both take the last unit (read-then-write). A release move gives it back.
 * - `total`: the parent row is locked, then the active quantities are summed against the limit.
 * The function is `security definer` (it writes a counter callers cannot), with a fixed empty
 * search path, fully qualified names, and no execute grant to anyone.
 * On Supabase two more invoker triggers close the API paths: a direct insert by an API role is
 * refused BEFORE any capacity check (no stock oracle, no snapshot filled), and an API role cannot
 * change the counter. `current_user` decides: a caller cannot become a non-API role (no SET ROLE
 * grant, no session setting changes it); Go Ship's functions run as their owner.
 */

/** Takes capacity for `rec` (insert, or a row coming back into the active set). */
function take(a: Cap, rec: 'new'): string[] {
  const link = `${rec}.${q(a.link)}`;
  if (a.model === 'remaining' && 'column' in a.limit) {
    const c = q(a.limit.column);
    return [
      `    update ${p(a)} set ${c} = ${c} - ${qty(a, rec)} where id = ${link} and ${c} >= ${qty(a, rec)};`,
      // No parent row: the link's foreign key refuses it (never a capacity message for it).
      `    if not found and exists (select 1 from ${p(a)} where id = ${link}) then`,
      `      ${raise(a, 'not enough left')};`,
      '    end if;',
    ];
  }
  const limit =
    'value' in a.limit
      ? String(a.limit.value)
      : `(select ${q(a.limit.column)} from ${p(a)} where id = ${link})`;
  return [
    `    perform 1 from ${p(a)} where id = ${link} for update;`,
    `    if (select coalesce(sum(${a.quantity ? `c.${q(a.quantity)}` : '1'}), 0) from ${t(a)} c`,
    `         where c.${q(a.link)} = ${link} and ${isActive(a.active, 'c')}) + ${qty(a, rec)} > ${limit} then`,
    `      ${raise(a, 'not enough left')};`,
    '    end if;',
  ];
}

function body(a: Cap): string[] {
  const act = (rec: string) => isActive(a.active, rec);
  const keeps = `new.${q(a.link)} is distinct from old.${q(a.link)}${a.quantity ? ` or ${qty(a, 'new')} is distinct from ${qty(a, 'old')}` : ''}`;
  const pairs = a.release.map((m) => `(${lit(m.from)}, ${lit(m.to)})`).join(', ');
  const give =
    a.model === 'remaining' && 'column' in a.limit
      ? [
          `      update ${p(a)} set ${q(a.limit.column)} = ${q(a.limit.column)} + ${qty(a, 'old')} where id = old.${q(a.link)};`,
        ]
      : [];
  const leave =
    a.active && a.model === 'remaining'
      ? [
          `    if ${act('old')} and not ${act('new')} then`,
          ...(pairs
            ? [
                `      if (old.${q(a.active.column)}, new.${q(a.active.column)}) in (${pairs}) then`,
                ...give.map((l) => `  ${l}`),
                '        return new;',
                '      end if;',
              ]
            : []),
          `      ${raise(a, `${a.table}.${a.active.column} cannot leave ${a.active.in.join(' or ')} without giving the capacity back`)};`,
          '    end if;',
        ]
      : [];
  const back = a.active
    ? [`    if not ${act('old')} and ${act('new')} then`, ...take(a, 'new'), '    end if;']
    : [];
  return [
    'begin',
    `  if tg_op = 'INSERT' then`,
    `    if ${act('new')} then`,
    ...take(a, 'new').map((l) => `  ${l}`),
    '    end if;',
    '    return new;',
    '  end if;',
    `  if tg_op = 'UPDATE' then`,
    `    if ${act('old')} and ${act('new')} and (${keeps}) then`,
    `      ${raise(a, `a counted ${a.table} row keeps its ${a.link}${a.quantity ? ` and ${a.quantity}` : ''}`)};`,
    '    end if;',
    ...leave,
    ...back,
    '    return new;',
    '  end if;',
    ...(a.model === 'remaining'
      ? [
          `  if ${act('old')} then`,
          `    ${raise(a, `a ${a.table} row cannot be deleted while it holds capacity`)};`,
          '  end if;',
        ]
      : []),
    '  return old;',
    'end $$;',
  ];
}

export function capacitySql(a: Cap, supabase: boolean): string {
  const n = capNames(a);
  const tag = marker(a.ids);
  const out = [
    ...(a.model === 'remaining' ? [reconcileTableSql(supabase), preflight(a)] : []),
    ...(n.counterCheck && a.model === 'remaining'
      ? [
          checkOnce(
            a,
            a.parentTable,
            n.counterCheck,
            `${q((a.limit as { column: string }).column)} >= 0`,
          ),
        ]
      : []),
    ...(n.quantityCheck ? [checkOnce(a, a.table, n.quantityCheck, `${q(a.quantity!)} > 0`)] : []),
    [
      `create or replace function public.${q(a.name)}() returns trigger`,
      `language plpgsql security definer set search_path = '' as $$`,
      ...body(a),
    ].join('\n'),
    noExecute(`public.${q(a.name)}()`, supabase),
    trig(n.take, a.name, 'before insert or update or delete', a.table),
  ];
  if (supabase) {
    out.push(
      guardFn(
        n.api,
        '',
        `${tag}: ${a.table} rows are created only through their operation`,
        '42501',
        'new',
      ),
      noExecute(`public.${q(n.api)}()`, supabase),
      // Fires before `_take` (trigger names run in order): refused before any capacity check.
      trig(n.api, n.api, 'before insert', a.table),
    );
    if ('column' in a.limit && a.model === 'remaining') {
      const c = q(a.limit.column);
      out.push(
        guardFn(
          n.counter,
          ` and new.${c} is distinct from old.${c}`,
          `${tag}: ${a.parentTable}.${a.limit.column} changes only through its operations`,
          '42501',
          'new',
        ),
        noExecute(`public.${q(n.counter)}()`, supabase),
        trig(n.counter, n.counter, `before update of ${c}`, a.parentTable),
      );
    }
  }
  return out.filter(Boolean).join('\n');
}

export function capacityMarkers(a: Cap, supabase: boolean): string[] {
  const n = capNames(a);
  const text = lit(marker(a.ids));
  return [
    `comment on function public.${q(a.name)}() is ${text};`,
    `comment on trigger ${q(n.take)} on ${t(a)} is ${text};`,
    ...(supabase ? [`comment on trigger ${q(n.api)} on ${t(a)} is ${text};`] : []),
    ...(supabase && a.model === 'remaining' && 'column' in a.limit
      ? [`comment on trigger ${q(n.counter)} on ${p(a)} is ${text};`]
      : []),
  ];
}

/** Rollback never drops these (plan §9.3); this is for tests that prove the trigger is needed. */
export function capacityDropSql(a: Cap): string {
  const n = capNames(a);
  return [
    `drop trigger if exists ${q(n.take)} on ${t(a)};`,
    `drop trigger if exists ${q(n.api)} on ${t(a)};`,
    `drop trigger if exists ${q(n.counter)} on ${p(a)};`,
    `drop function if exists public.${q(a.name)}();`,
    `drop function if exists public.${q(n.api)}();`,
    `drop function if exists public.${q(n.counter)}();`,
  ].join('\n');
}
