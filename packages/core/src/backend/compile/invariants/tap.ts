import type { ContractEntity, ContractField } from '@go-ship/schemas';
import { asUser, USER_B } from '../pgtap-fixtures';
import { lit, q } from '../sql';
import type { InvArtifact } from './plan';

/* Building blocks of the `[INV-n]` pgTAP cases (C3-B). */

export interface Ctx {
  e: ContractEntity;
  /** The fixture row. */
  id: string;
  /** A fresh row id. */
  fresh: () => string;
  tag: string;
}

export const tbl = (a: InvArtifact) => `public.${q(a.table)}`;
export const throws = (sql: string, code: string, name: string) =>
  `select throws_ok(${lit(sql)}, ${lit(code)}, null, ${lit(name)});`;
export const lives = (sql: string, name: string) => `select lives_ok(${lit(sql)}, ${lit(name)});`;
/**
 * A write as signed-in user B (owner of every fixture row), its error swallowed; then `check` runs
 * as the table owner, who sees every row (as B, row-level security could hide a broken row).
 */
export const direct = (sql: string, check: string) =>
  `${asUser(USER_B, `do $goship_try$ begin ${sql}; exception when others then null; end $goship_try$;`)}\n${check}`;

/** A value that differs from the column's, whatever it is (null included). */
export function changed(f: ContractField): string {
  const c = q(f.column);
  if (['int', 'numeric', 'money'].includes(f.type)) return `coalesce(${c}, 0) + 1`;
  if (f.type === 'bool') return `not coalesce(${c}, false)`;
  if (f.type === 'date' || f.type === 'timestamptz')
    return `coalesce(${c}, now()) + interval '1 day'`;
  if (f.type === 'uuid' || f.type === 'ref') return 'gen_random_uuid()';
  if (f.type === 'jsonb') return `'{"goship": 1}'::jsonb`;
  return `coalesce(${c}, '') || 'x'`;
}
