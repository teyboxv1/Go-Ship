import { lit } from '../sql';
import { direct, lives, throws } from './tap';

/*
 * C3-F: one `[INV-n]` case of a typed database rule, as data. Supabase renders every case as a
 * pgTAP assertion (unchanged output); the TypeScript and Laravel suites run the cases that need
 * no Supabase role (`throws`, `lives`, `ok`) against their own migrations. A `pgtap` case is the
 * signed-in direct path through row-level security: Supabase only.
 */
export type RuleCase =
  | { kind: 'throws'; sql: string; code: string; name: string }
  | { kind: 'lives'; sql: string; name: string }
  | { kind: 'ok'; expr: string; name: string }
  | { kind: 'pgtap'; sql: string };

export const caseThrows = (sql: string, code: string, name: string): RuleCase => ({
  kind: 'throws',
  sql,
  code,
  name,
});
export const caseLives = (sql: string, name: string): RuleCase => ({ kind: 'lives', sql, name });
export const caseOk = (expr: string, name: string): RuleCase => ({ kind: 'ok', expr, name });
export const casePgTap = (sql: string): RuleCase => ({ kind: 'pgtap', sql });
/** A signed-in write whose effect `check` asserts (Supabase only). */
export const caseDirect = (sql: string, check: string): RuleCase => casePgTap(direct(sql, check));

export function renderCase(c: RuleCase): string {
  if (c.kind === 'throws') return throws(c.sql, c.code, c.name);
  if (c.kind === 'lives') return lives(c.sql, c.name);
  if (c.kind === 'ok') return `select ok(${c.expr}, ${lit(c.name)});`;
  return c.sql;
}
