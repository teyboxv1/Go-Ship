import type { SecurityEvidence } from '@go-ship/schemas';
import { NEEDS_RULES, NO_DB, NO_ROUTE, NO_TEST, TODO_RULE } from './runtime-tests';

/*
 * C2-E: why a security case has no test on a stack, in three kinds a person can act on.
 * - not-applicable: the stack has no such path (no direct table or database function on an own
 *   server; a rule no generated route uses; a column the function sets itself).
 * - untested: the behavior exists and is enforced, but no generated test decides it.
 * - unsupported-behavior: the behavior is not generated yet (a business rule left as TODO, or
 *   an operation refused until the coding agent implements its rules).
 * Anything not recognised is `untested`: a case is never called not applicable by default.
 */

type Category = NonNullable<SecurityEvidence['category']>;

const RULES: [RegExp | string, Category][] = [
  [NO_DB, 'not-applicable'],
  [NO_ROUTE, 'not-applicable'],
  [NO_TEST, 'untested'],
  [TODO_RULE, 'unsupported-behavior'],
  [NEEDS_RULES, 'unsupported-behavior'],
  // Supabase (compile/pgtap-security-*.ts, pgtap-surface.ts)
  [/still has TODO lines/, 'unsupported-behavior'],
  [/sets \w+ itself; a caller cannot name another row/, 'not-applicable'],
  [/rows are written only inside .*; its function cases cover this/, 'not-applicable'],
  [/which this caller may not set$/, 'not-applicable'],
  [/is open to signed-out visitors by design/, 'not-applicable'],
  [/^the function makes no write a table could$/, 'not-applicable'],
  [/^the function writes nothing a direct write may not$/, 'not-applicable'],
  [/^every state of the machine may make this move$/, 'not-applicable'],
  [/^the function takes every column of the table$/, 'not-applicable'],
  [/^rows of this table are made by the sign-up trigger$/, 'not-applicable'],
  [/^no column a direct update may set$/, 'not-applicable'],
  [/the hold itself is checked on the runtimes/, 'untested'],
  [/^no hidden \w+ row could be built$/, 'untested'],
];

/** The category a known reason has; null for a reason no rule names (tests require none). */
export function knownCategoryOf(reason: string): Category | null {
  for (const [pattern, category] of RULES)
    if (typeof pattern === 'string' ? reason.endsWith(pattern) : pattern.test(reason))
      return category;
  return null;
}

export const categoryOf = (reason: string): Category => knownCategoryOf(reason) ?? 'untested';

/** The evidence with its category set (unsupported only). */
export const categorized = (e: SecurityEvidence): SecurityEvidence =>
  e.status === 'unsupported' ? { ...e, category: categoryOf(e.reason ?? '') } : e;
