import type { BackendContractContent, Operation } from '@go-ship/schemas';
import { linkedRows } from '../linked-rows';
import { marker } from '../invariants/names';
import { hiddenCheck } from '../rpc-snapshots';
import { lit, q } from '../sql';
import { preconditionsOf } from './plan';
import type { PreArtifact, PreTest } from './types';

/*
 * C3-C2 in the Supabase function (plan §3): after the caller's scope check ("Not found" first, so
 * no rule result is ever observable on a row the caller may not see) and before the write. The
 * operation's row is locked for update first; then each check reads stored rows only, locked.
 */

type C = BackendContractContent;
type Path = Extract<PreTest, { form: 'actor' | 'linked' }>;

export const PRE_DECLARE = ['goship_pre text;', 'goship_n bigint;'];

const raise = (a: PreArtifact) =>
  `raise exception ${lit(`${marker([a.id])}: ${a.statement.replace(/\s+/g, ' ')}`)} using errcode = '23514'`;

const CMP = { '<': '<', '<=': '<=', '>': '>', '>=': '>=', '=': '=', '<>': '<>' } as const;

function countLines(a: PreArtifact & { test: { form: 'count' } }, id: string) {
  const t = a.test;
  const filter = `c.${q(t.link)} = ${id}${t.where ? ` and c.${q(t.where.column)} in (${t.where.in.map(lit).join(', ')})` : ''}`;
  // `>`/`>=`: only rows locked for share count (none can leave the state or go until commit).
  const count =
    t.lock === 'rows'
      ? `(select 1 from public.${q(t.child)} c where ${filter} for share of c) s`
      : `public.${q(t.child)} c where ${filter}`;
  // Parent-locked counts are exact only when the count's statement sees every change committed
  // before the parent lock was granted (read committed) or a conflict aborts (serializable).
  // Repeatable read would count on a stale snapshot: refuse it (fail closed, C3-C2 verification).
  const level =
    t.lock === 'parent'
      ? [
          `if current_setting('transaction_isolation') = 'repeatable read' then`,
          `  raise exception 'goship:${a.id}: this check needs read committed or serializable isolation' using errcode = '25000';`,
          `end if;`,
        ]
      : [];
  return [
    ...level,
    `select count(*) into goship_n from ${count};`,
    `if not (goship_n ${CMP[t.comparator]} ${t.n}) then`,
    `  ${raise(a)};`,
    `end if;`,
  ];
}

/** The stored value at the end of the path, every row on the way locked for share. */
function pathRead(a: PreArtifact & { test: Path }, id: string): string {
  const t = a.test;
  const create = t.start.key !== null;
  const rows = create ? t.steps : [{ table: a.table, column: t.start.column }, ...t.steps];
  const alias = (i: number) => `s${i}`;
  const from = rows.map((r, i) =>
    i === 0
      ? `public.${q(r.table)} ${alias(i)}`
      : `join public.${q(r.table)} ${alias(i)} on ${alias(i)}.id = ${alias(i - 1)}.${q(rows[i - 1]!.column)}`,
  );
  const last = rows.length - 1;
  return `select ${alias(last)}.${q(rows[last]!.column)}::text into goship_pre from ${from.join(' ')} where ${alias(0)}.id = ${id} for share;`;
}

function failWhen(t: Path): string {
  const missing = 'goship_pre is null';
  if (t.test === 'is') return `${missing} or auth.uid() is null or goship_pre <> auth.uid()::text`;
  if (t.test === 'is-not')
    return `${missing} or auth.uid() is null or goship_pre = auth.uid()::text`;
  const list = t.values.map(lit).join(', ');
  return `${missing} or goship_pre ${t.test === 'in' ? 'not in' : 'in'} (${list})`;
}

function checkLines(c: C, op: Operation, a: PreArtifact): string[] {
  const t = a.test;
  if (t.form === 'count') return countLines({ ...a, test: t }, `(payload->>'id')::uuid`);
  const p = { ...a, test: t };
  const start = t.start.key ? `(payload->>${lit(t.start.key)})::uuid` : `(payload->>'id')::uuid`;
  // A create's parent is read through the caller's visibility first (plan §8.2).
  const first = c.entities.find((e) => e.table === t.steps[0]?.table);
  const seen = linkedRows(c, op).some((l) => l.entity === a.entity && l.key === t.start.key);
  const visible = t.start.key && first && !seen ? hiddenCheck(c, op, first, start) : [];
  return [
    ...visible.map((l) => l.replace(/^ {2}/, '')),
    pathRead(p, start),
    `if ${failWhen(t)} then`,
    `  ${raise(a)};`,
    `end if;`,
  ];
}

/** The lines of every precondition of `op`, indented for its function body (none: []). */
export function preconditionSql(c: C, op: Operation, to?: string): string[] {
  // C3-D1: one target's preconditions only, when the operation declares several.
  const pre = preconditionsOf(c, op.id).filter((a) => to === undefined || a.move?.to === to);
  if (!pre.length) return [];
  const table = pre[0]!.table;
  const lock =
    op.effect === 'create'
      ? []
      : [`perform 1 from public.${q(table)} where id = (payload->>'id')::uuid for update;`];
  const body = pre.flatMap((a) => {
    const lines = [`-- ${a.id} (precondition): ${a.statement.replace(/\s+/g, ' ')}`];
    const check = checkLines(c, op, a);
    if (!a.move?.from) return [...lines, ...check];
    const at = `exists (select 1 from public.${q(table)} where id = (payload->>'id')::uuid and ${q(a.move.column)} = ${lit(a.move.from)})`;
    return [...lines, `if ${at} then`, ...check.map((l) => `  ${l}`), `end if;`];
  });
  return [...lock, ...body].map((l) => `  ${l}`);
}
