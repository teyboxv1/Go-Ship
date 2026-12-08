import type { Condition, ConditionLiteral } from '@go-ship/schemas';

/*
 * Typed conditions as SQL (C2 checkpoint B, for C2-C). RLS policies are DDL and cannot take bind
 * parameters, so a literal is written so that nothing in it can end the literal: a string
 * becomes `convert_from('\x<hex>'::bytea, 'UTF8')` (only hex digits reach the SQL), a number is
 * checked to be finite and written by `String`, a boolean is `true` or `false`. Column names come
 * from the contract (`column`), never from the condition's text. `unsupported` compiles to
 * `false` (deny).
 */

const hex = (s: string) =>
  Array.from(new TextEncoder().encode(s), (b) => b.toString(16).padStart(2, '0')).join('');

export function sqlLiteral(v: ConditionLiteral): string {
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error('A condition number must be finite.');
    return String(v);
  }
  return `convert_from('\\x${hex(v)}'::bytea, 'UTF8')`;
}

/** A quoted identifier (`"status"`); `column` comes from the contract's own field. */
const ident = (column: string) => `"${column.replace(/"/g, '""')}"`;

/** One condition on `row`, with the field's column given by the contract. */
export function conditionSql(
  cond: Condition,
  row: string,
  columnOf: (field: { entity: string; field: string }) => string | undefined,
): string {
  if (cond.kind === 'unsupported') return 'false';
  const column = columnOf(cond.field);
  if (!column) return 'false';
  const col = `${row}.${ident(column)}`;
  if (cond.kind === 'equals') return `${col} = ${sqlLiteral(cond.value)}`;
  const values = cond.kind === 'in' ? cond.values : cond.in;
  return `${col} in (${values.map(sqlLiteral).join(', ')})`;
}
