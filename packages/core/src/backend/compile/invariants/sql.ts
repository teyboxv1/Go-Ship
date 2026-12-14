import { lit, q } from '../sql';
import { rangeSql } from '../range';
import { brokenSql, checkBody, inList } from './broken';
import { capacityDropSql, capacityMarkers, capacitySql } from './capacity-sql';
import { derivedDropSql, derivedMarkers, derivedSql } from './derived-sql';
import { marker } from './names';
import type { InvArtifact } from './plan';
import { immutableSql, transitionSql } from './triggers';

/*
 * The database artifacts of typed rules (C3-B; capacity and derived since C3-C1). Every statement
 * is safe to run again: a baseline and every migration delta re-run them. A new constraint or
 * index is added only when existing rows already satisfy it; otherwise the migration stops with
 * the rule id and nothing changes (it runs inside the delta's transaction). Each artifact carries
 * `goship:INV-n` as a comment.
 */

type A<K extends InvArtifact['kind']> = Extract<InvArtifact, { kind: K }>;

const t = (a: InvArtifact) => `public.${q(a.table)}`;
const stop = (a: InvArtifact, what: string) =>
  `raise exception ${lit(`Go Ship ${a.ids.join(', ')}: existing ${a.table} rows break the rule (${what}); fix them, then run the migration again.`)}`;

const constraintExists = (a: InvArtifact) =>
  `exists (select 1 from pg_constraint where conname = ${lit(a.name)} and conrelid = '${t(a)}'::regclass)`;

/** Adds a named constraint once, after checking no existing row breaks it. */
const addOnce = (a: InvArtifact, what: string, def: string) =>
  `do $goship_inv$ begin
  if not ${constraintExists(a)} then
    if exists (${brokenSql(a)}) then ${stop(a, what)}; end if;
    alter table ${t(a)} add constraint ${q(a.name)} ${def};
  end if;
end $goship_inv$;`;

function uniqueSql(a: A<'unique'>): string {
  const filter = a.where ? ` where ${inList(a.where)}` : '';
  return `do $goship_inv$ begin
  if to_regclass(${lit(`public.${q(a.name)}`)}) is null then
    if exists (${brokenSql(a)}) then ${stop(a, `(${a.columns.join(', ')}) repeated`)}; end if;
    create unique index ${q(a.name)} on ${t(a)} (${a.columns.map(q).join(', ')})${filter};
  end if;
end $goship_inv$;`;
}

const exclusionDef = (a: A<'exclusion'>) =>
  `exclude using gist (${q(a.resource)} with =, ${rangeSql(a.dates, q(a.start), q(a.end), a.inclusive)} with &&)${a.active ? ` where (${inList(a.active)})` : ''}`;

/** The SQL that creates the artifact (nothing for a reused structure constraint). */
function createSql(a: InvArtifact, supabase: boolean): string {
  if (a.reused) return '';
  if (a.kind === 'unique') return uniqueSql(a);
  if (a.kind === 'check') {
    const body = checkBody(a.column, a.test, a.other);
    return addOnce(a, body, `check (${body})`);
  }
  if (a.kind === 'exclusion') return addOnce(a, 'overlapping rows', exclusionDef(a));
  if (a.kind === 'immutable') return immutableSql(a, supabase);
  if (a.kind === 'transition') return transitionSql(a, supabase);
  if (a.kind === 'capacity') return capacitySql(a, supabase);
  if (a.kind === 'derived') return derivedSql(a, supabase);
  return '';
}

/** `comment on …`: how a database (and its tests) find the rule an artifact enforces. */
export function markerSql(a: InvArtifact, supabase = true): string {
  const text = lit(marker(a.ids));
  if (a.kind === 'unique' && !a.reused) return `comment on index public.${q(a.name)} is ${text};`;
  if (a.kind === 'capacity') return capacityMarkers(a, supabase).join('\n');
  if (a.kind === 'derived') return derivedMarkers(a).join('\n');
  if (a.kind === 'immutable' || a.kind === 'transition')
    return [
      `comment on function public.${q(a.name)}() is ${text};`,
      `comment on trigger ${q(a.name)} on ${t(a)} is ${text};`,
    ].join('\n');
  return `comment on constraint ${q(a.name)} on ${t(a)} is ${text};`;
}

export function artifactSql(a: InvArtifact, supabase: boolean): string {
  const head = `-- ${marker(a.ids)} (${a.kind}${a.reused ? ', the structure constraint above' : ''})`;
  return [head, createSql(a, supabase), markerSql(a, supabase)].filter(Boolean).join('\n');
}

/**
 * Removes an artifact Go Ship created; a reused structure constraint stays. Rollback never calls
 * it for capacity or derived artifacts (plan §9.3: protection is never removed) — only tests do.
 */
export function dropSql(a: InvArtifact): string {
  if (a.reused) return '';
  if (a.kind === 'unique') return `drop index if exists public.${q(a.name)};`;
  if (a.kind === 'capacity') return capacityDropSql(a);
  if (a.kind === 'derived') return derivedDropSql(a);
  if (a.kind === 'immutable' || a.kind === 'transition')
    return [
      `drop trigger if exists ${q(a.name)} on ${t(a)};`,
      ...(a.kind === 'immutable'
        ? [`drop trigger if exists ${q(`${a.name}_truncate`)} on ${t(a)};`]
        : []),
      `drop function if exists public.${q(a.name)}();`,
    ].join('\n');
  return `alter table ${t(a)} drop constraint if exists ${q(a.name)};`;
}
