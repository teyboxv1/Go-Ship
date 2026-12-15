import type { ContractEntity, ContractField } from '@go-ship/schemas';
import { lit, q } from './sql';

export const USER_A = '00000000-0000-4000-8000-00000000000a';
export const USER_B = '00000000-0000-4000-8000-00000000000b';
export const rowId = (i: number, n = 1) =>
  `00000000-0000-4000-${(8000 + n).toString(16)}-${(i + 1).toString(16).padStart(12, '0')}`;

/** Columns that are the end of a time range (they must come after the start). */
const isEnd = (e: ContractEntity, f: ContractField) =>
  /(^|_)(end|ends|until|finish|to|checkout|return)(_|$)/i.test(f.column) ||
  e.exclusions.some((x) => x.end === f.column) ||
  e.checks.some((c) => c.kind === 'compare' && c.other === f.column && c.op?.startsWith('<'));

/** A number that satisfies the column's range check. */
function inRange(e: ContractEntity, f: ContractField, base: number) {
  const r = e.checks.find((c) => c.kind === 'range' && c.column === f.column);
  let n = base;
  if (r?.max !== undefined) n = Math.min(n, r.max);
  if (r?.min !== undefined) n = Math.max(n, r.min);
  return String(n);
}

/** A valid value for a column (inside its checks); links point at the parent's fixture row. */
export function value(e: ContractEntity, f: ContractField, ids: Map<string, string>): string {
  const allowed = e.checks.find((c) => c.kind === 'in' && c.column === f.column)?.values?.[0];
  if (allowed) return lit(allowed);
  switch (f.type) {
    case 'ref':
      return lit(ids.get(f.ref ?? '') ?? USER_B);
    case 'uuid':
      return lit(USER_B);
    case 'int':
    case 'numeric':
      return inRange(e, f, 1);
    case 'money':
      return inRange(e, f, 1000);
    case 'bool':
      return 'false';
    case 'date':
      return isEnd(e, f) ? `'2026-06-02'` : `'2026-06-01'`;
    case 'timestamptz':
      return isEnd(e, f) ? `'2026-06-01T11:00:00Z'` : `'2026-06-01T10:00:00Z'`;
    case 'enum':
      return lit(f.enumValues?.[0] ?? '');
    case 'jsonb':
      return `'[]'::jsonb`;
    default:
      return /email/i.test(f.column)
        ? lit(`${e.table}-b@example.test`)
        : lit(`${e.name} ${f.name}`.slice(0, 30));
  }
}

/** A fixture row; calculated columns are left to the database; `fixed` = column → SQL value. */
export function insert(
  e: ContractEntity,
  id: string,
  ids: Map<string, string>,
  fixed: Record<string, string> = {},
) {
  const fields = e.fields.filter((f) => f.column !== 'id' && !f.derived);
  const cols = ['id', ...fields.map((f) => f.column)].map(q).join(', ');
  const vals = [lit(id), ...fields.map((f) => fixed[f.column] ?? value(e, f, ids))].join(', ');
  return `insert into public.${q(e.table)} (${cols}) values (${vals})`;
}

/** For tables people sign up into: the sign-up trigger already made the row; fill it in. */
export const upsert = (e: ContractEntity) => {
  const cols = e.fields.filter((f) => f.column !== 'id' && !f.derived).map((f) => q(f.column));
  return cols.length
    ? ` on conflict (id) do update set ${cols.map((x) => `${x} = excluded.${x}`).join(', ')}`
    : ' on conflict (id) do nothing';
};

/** `insert … select` a copy of the fixture row with a new id and some columns changed. */
/**
 * V1 (C5): a single copy that must not collide with its source under a no-overlap rule (a status
 * move or a trigger case on a booking): its time range moves 400 days later.
 */
export const apart = (e: ContractEntity, days = 400): Record<string, string> =>
  Object.fromEntries(
    e.exclusions.flatMap((x) =>
      [x.start, x.end].map((col) => [
        col,
        e.fields.find((f) => f.column === col)?.type === 'date'
          ? `${q(col)} + ${days}`
          : `${q(col)} + interval '${days} days'`,
      ]),
    ),
  );

export function copyRow(
  e: ContractEntity,
  from: string,
  to: string,
  change: Record<string, string>,
) {
  const fields = e.fields.filter((f) => f.column !== 'id' && !f.derived);
  const cols = ['id', ...fields.map((f) => f.column)].map(q).join(', ');
  const vals = [lit(to), ...fields.map((f) => change[f.column] ?? q(f.column))].join(', ');
  return `insert into public.${q(e.table)} (${cols}) select ${vals} from public.${q(e.table)} where id = ${lit(from)}`;
}

/** Runs SQL as a signed-in user (or a guest when null), then back to the test owner. */
export const asUser = (user: string | null, sql: string) =>
  user
    ? `set local role authenticated;\nselect set_config('request.jwt.claim.sub', ${lit(user)}, true);\n${sql}\nreset role;`
    : `set local role anon;\nselect set_config('request.jwt.claim.sub', '', true);\n${sql}\nreset role;`;
