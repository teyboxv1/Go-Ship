import { noExecute } from '../helpers-sql';
import { lit, q } from '../sql';
import { ident, marker } from './names';
import type { DerivedArtifact, InvArtifact } from './types';

/*
 * C3-C1 derived values (plan §3.3, §9.1).
 * - snapshot: copied from the linked row when the row is written, and never changed after. The
 *   trigger is `security invoker` and fills the value only inside a trusted path: a Go Ship
 *   function (it runs as its owner) or the own-server runtime's database user. On Supabase an API
 *   role (`anon`, `authenticated`) gets nothing filled — a direct insert behaves exactly as before
 *   (a NOT NULL column it cannot write still refuses it), and a value it sends is refused. So the
 *   trigger never turns a refused direct insert into an accepted one, and never copies a row the
 *   caller may not read (the function and the runtime check that before they write).
 * - total: the sum of the lines, kept by a trigger on the lines; an API role cannot set it.
 */

export type Der = InvArtifact & DerivedArtifact;

const API = `current_user in ('anon', 'authenticated')`;
const t = (a: Der) => `public.${q(a.table)}`;

const fn = (name: string, body: string[], definer = false) =>
  [
    `create or replace function public.${q(name)}() returns trigger`,
    `language plpgsql${definer ? ' security definer' : ''} set search_path = '' as $$`,
    'begin',
    ...body,
    'end $$;',
  ].join('\n');

const trig = (name: string, when: string, table: string, fnName = name) =>
  [
    `drop trigger if exists ${q(name)} on public.${q(table)};`,
    `create trigger ${q(name)} ${when} on public.${q(table)}`,
    `  for each row execute function public.${q(fnName)}();`,
  ].join('\n');

function snapshotSql(a: Der, supabase: boolean): string {
  if (a.source.as !== 'snapshot') return '';
  const c = q(a.column);
  const link = q(a.source.link);
  const tag = marker(a.ids);
  const body = [
    `  if tg_op = 'UPDATE' then`,
    `    if new.${c} is distinct from old.${c} or new.${link} is distinct from old.${link} then`,
    `      raise exception ${lit(`${tag}: ${a.table}.${a.column} is copied when the row is written and cannot change`)} using errcode = '23514';`,
    '    end if;',
    '    return new;',
    '  end if;',
    ...(supabase
      ? [
          `  if ${API} then`,
          `    if new.${c} is not null then`,
          `      raise exception ${lit(`${tag}: ${a.table}.${a.column} is set by the server`)} using errcode = '42501';`,
          '    end if;',
          '    return new;',
          '  end if;',
        ]
      : []),
    `  select s.${q(a.source.column)} into new.${c} from public.${q(a.source.table)} s where s.id = new.${link};`,
    '  return new;',
  ];
  return [
    fn(a.name, body),
    noExecute(`public.${q(a.name)}()`, supabase),
    trig(a.name, `before insert or update of ${c}, ${link}`, a.table),
  ].join('\n');
}

export const totalNames = (a: Der) => ({
  sync: ident(`${a.name}_sync`),
  guard: ident(`${a.name}_api`),
});

function totalSql(a: Der, supabase: boolean): string {
  if (a.source.as !== 'total') return '';
  const s = a.source;
  const n = totalNames(a);
  const c = q(a.column);
  const tag = marker(a.ids);
  const sync = [
    `  update ${t(a)} p set ${c} = (select coalesce(sum(l.${q(s.sum)}), 0) from public.${q(s.table)} l where l.${q(s.link)} = p.id)`,
    `   where p.id in (case when tg_op <> 'INSERT' then old.${q(s.link)} end, case when tg_op <> 'DELETE' then new.${q(s.link)} end);`,
    '  return null;',
  ];
  const guard = [
    `  if ${API} then`,
    `    if tg_op = 'INSERT' and new.${c} is not null or tg_op = 'UPDATE' and new.${c} is distinct from old.${c} then`,
    `      raise exception ${lit(`${tag}: ${a.table}.${a.column} is the total of its lines`)} using errcode = '42501';`,
    '    end if;',
    '    return new;',
    '  end if;',
    `  if tg_op = 'INSERT' then new.${c} := 0; end if;`,
    '  return new;',
  ];
  return [
    fn(n.sync, sync, true),
    noExecute(`public.${q(n.sync)}()`, supabase),
    trig(n.sync, 'after insert or update or delete', s.table),
    fn(n.guard, guard),
    noExecute(`public.${q(n.guard)}()`, supabase),
    trig(n.guard, `before insert or update of ${c}`, a.table),
  ].join('\n');
}

export const derivedSql = (a: Der, supabase: boolean) =>
  a.source.as === 'snapshot' ? snapshotSql(a, supabase) : totalSql(a, supabase);

export function derivedMarkers(a: Der): string[] {
  const text = lit(marker(a.ids));
  if (a.source.as === 'snapshot')
    return [
      `comment on function public.${q(a.name)}() is ${text};`,
      `comment on trigger ${q(a.name)} on ${t(a)} is ${text};`,
    ];
  const n = totalNames(a);
  return [
    `comment on function public.${q(n.sync)}() is ${text};`,
    `comment on trigger ${q(n.sync)} on public.${q(a.source.table)} is ${text};`,
    `comment on trigger ${q(n.guard)} on ${t(a)} is ${text};`,
  ];
}

/** Rollback never drops these (plan §9.3); this is for tests that prove the trigger is needed. */
export function derivedDropSql(a: Der): string {
  if (a.source.as === 'snapshot')
    return `drop trigger if exists ${q(a.name)} on ${t(a)};\ndrop function if exists public.${q(a.name)}();`;
  const n = totalNames(a);
  return [
    `drop trigger if exists ${q(n.sync)} on public.${q(a.source.table)};`,
    `drop trigger if exists ${q(n.guard)} on ${t(a)};`,
    `drop function if exists public.${q(n.sync)}();`,
    `drop function if exists public.${q(n.guard)}();`,
  ].join('\n');
}
