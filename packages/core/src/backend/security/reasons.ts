/*
 * Why a security case has no generated test on an own-server stack (security/categories.ts sorts
 * them into the kinds a person can act on).
 */

export const NO_DB =
  'own-server stacks expose no database functions or tables to callers; the API is the only way in';
/** No generated route uses the rule (read-back or structural rule, or every operation held). */
export const NO_ROUTE =
  'no generated route uses this rule on this stack; callers can reach it only through the API, so it cannot be reached';
export const NO_TEST = 'no generated test of this stack decides this case';
export const TODO_RULE = 'needs its business rule before its create tests run (they are todos)';
/** V1: the operation is refused (501) until the coding agent implements its required rules. */
export const NEEDS_RULES =
  'is refused (501) until the coding agent implements its rules; its cases run then';
