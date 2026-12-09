import { noExecute } from '../helpers-sql';
import { lit, q } from '../sql';
import { marker } from './names';
import type { InvArtifact, Where } from './plan';

/*
 * Trigger artifacts (C3-B). They fire for every role and every path — a direct table write, a
 * Go Ship function running as its owner, a cascade from a parent, the service role — so no
 * permitted write path can skip them. Only a superuser turning triggers off can (not an API path).
 */

type A<K extends InvArtifact['kind']> = Extract<InvArtifact, { kind: K }>;

const inList = (rec: 'old' | 'new', w: Where) =>
  `${rec}.${q(w.column)} in (${w.in.map(lit).join(', ')})`;

const fn = (a: InvArtifact, body: string[]) =>
  [
    `create or replace function public.${q(a.name)}() returns trigger`,
    `language plpgsql set search_path = '' as $$`,
    'begin',
    ...body,
    'end $$;',
  ].join('\n');

const trigger = (a: InvArtifact, when: string, level = 'for each row') =>
  [
    `drop trigger if exists ${q(a.name)} on public.${q(a.table)};`,
    `create trigger ${q(a.name)} ${when} on public.${q(a.table)}`,
    `  ${level} execute function public.${q(a.name)}();`,
  ].join('\n');

/**
 * Immutable rows or columns: an update that changes them, or a delete of a whole immutable row,
 * is refused (`23001`). With `after`, only rows already in those states are frozen.
 */
export function immutableSql(a: A<'immutable'>, supabase: boolean): string {
  const whole = a.rules.filter((r) => !r.columns.length);
  const body: string[] = [];
  if (whole.length)
    body.push(
      `  if tg_op = 'TRUNCATE' then`,
      `    raise exception ${lit(`${marker(whole.map((r) => r.id))}: ${a.table} rows cannot be removed`)} using errcode = '23001';`,
      '  end if;',
    );
  for (const r of a.rules) {
    const after = r.after ? ` and ${inList('old', r.after)}` : '';
    const what = r.columns.length
      ? `tg_op = 'UPDATE' and (${r.columns.map((c) => `old.${q(c)} is distinct from new.${q(c)}`).join(' or ')})`
      : `tg_op in ('UPDATE', 'DELETE')`;
    const text = r.columns.length
      ? `${a.table}.${r.columns.join(', ')} cannot change`
      : `${a.table} rows cannot be changed or deleted`;
    body.push(
      `  if ${what}${after} then`,
      `    raise exception ${lit(`goship:${r.id}: ${text}${r.after ? ` once ${r.after.column} is ${r.after.in.join(' or ')}` : ''}`)} using errcode = '23001';`,
      '  end if;',
    );
  }
  body.push(`  if tg_op = 'DELETE' then return old; end if;`, '  return new;');
  const fields = [...new Set(a.rules.flatMap((r) => r.columns))];
  const rowLevel = whole.length
    ? 'before update or delete'
    : `before update of ${fields.map(q).join(', ')}`;
  return [
    fn(a, body),
    noExecute(`public.${q(a.name)}()`, supabase),
    trigger(a, rowLevel),
    ...(whole.length
      ? [
          `drop trigger if exists ${q(`${a.name}_truncate`)} on public.${q(a.table)};`,
          `create trigger ${q(`${a.name}_truncate`)} before truncate on public.${q(a.table)}`,
          `  for each statement execute function public.${q(a.name)}();`,
        ]
      : []),
  ].join('\n');
}

/**
 * Legal state moves: a change of the state field outside the legal moves is refused (`23514`).
 * On Supabase, when every move runs through a Go Ship function, an API role (`anon`,
 * `authenticated`) changing the field directly is refused too (`42501`): the function's checks and
 * effects cannot be skipped by writing the column (plan §10.6).
 */
export function transitionSql(a: A<'transition'>, supabase: boolean): string {
  const col = q(a.column);
  const tag = marker(a.ids);
  const pairs = a.legal.map((m) => `(${lit(m.from)}, ${lit(m.to)})`).join(', ');
  const body = [
    `  if new.${col} is not distinct from old.${col} then return new; end if;`,
    `  if (old.${col}, new.${col}) not in (${pairs || `(null, null)`}) then`,
    `    raise exception ${lit(`${tag}: ${a.table}.${a.column} cannot move from % to %`)}, old.${col}, new.${col} using errcode = '23514';`,
    '  end if;',
    ...(supabase && !a.direct
      ? [
          `  if current_user in ('anon', 'authenticated') then`,
          `    raise exception ${lit(`${tag}: ${a.table}.${a.column} moves only through its operation`)} using errcode = '42501';`,
          '  end if;',
        ]
      : []),
    '  return new;',
  ];
  return [
    fn(a, body),
    noExecute(`public.${q(a.name)}()`, supabase),
    trigger(a, `before update of ${col}`),
  ].join('\n');
}
