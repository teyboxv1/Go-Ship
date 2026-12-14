import type { SecurityStack } from '@go-ship/schemas';

/*
 * C3-F (fix plan §1.2, generator assurance): the rule kinds whose compiler Go Ship's own tests
 * prove by mutation on each stack: the kind's artifact is switched off and its `[INV-n]` test must
 * fail. A property of Go Ship's compiler, never evidence about a user's app or deployment. A kind
 * is listed only with the test that proves it; a kind not listed is not mutation-proven there.
 */

const DB_GATE = 'C3-F own-server suite mutation (core stacks/db-rule-gate.db.test.ts, PGlite)';
const T_INV_3 = 'T-INV-3 mutation (core compile/invariants/invariants.db.test.ts)';

export const MUTATION_PROVEN: Record<SecurityStack, Readonly<Record<string, string>>> = {
  supabase: {
    unique: T_INV_3,
    check: T_INV_3,
    exclusion: T_INV_3,
    reference: T_INV_3,
    immutable: T_INV_3,
    transition: T_INV_3,
    capacity: T_INV_3,
    derived: T_INV_3,
    precondition: 'C3-C2 mutation (core compile/preconditions/mutation.db.test.ts)',
  },
  typescript: {
    unique: DB_GATE,
    check: DB_GATE,
    exclusion: DB_GATE,
    reference: DB_GATE,
    immutable: DB_GATE,
    transition: DB_GATE,
    capacity: 'CI typescript job: Mutation check (perfume-typed, capacity trigger dropped)',
    precondition:
      'CI typescript job: Mutation check (review-preconditions, precondition evaluator skipped)',
  },
  laravel: {
    unique: DB_GATE,
    check: DB_GATE,
    exclusion: DB_GATE,
    reference: DB_GATE,
    immutable: DB_GATE,
    transition: DB_GATE,
  },
};

/** "Go Ship's compiler for this rule type is tested" (or why it is not), per stack and kind. */
export function generatorAssurance(stack: SecurityStack, kind: string | undefined): string {
  const by = kind ? MUTATION_PROVEN[stack][kind] : undefined;
  return by
    ? `mutation-proven: Go Ship's compiler for ${kind} is tested (${by})`
    : `not mutation-proven on ${stack}${kind ? ` for ${kind}` : ''}`;
}
