import { describe, expect, it } from 'vitest';
import { reviewTargets } from '../../test-fixtures-preconditions';
import { asUser, testEngine } from '../test-db';
import { cut, same, type Mutant } from './mutants';
import { decide, deployed, EDITOR, err, M, R1, R2, review, statusOf } from './test-world';

/*
 * C3-D1 mutations (plan §9.4): each breaks one part of a two-target move in the generated SQL;
 * its check must hold on the real output and fail on the mutant.
 */

const base = reviewTargets();
const two = `${review(1, 'accept', R1)}; ${review(2, 'accept', R2)}`;
const CHOOSE = 'Choose what this Manuscript moves to: accepted, rejected';
const TARGET_CHECK =
  /if coalesce\(payload->>'to', ''\) not in \('accepted', 'rejected'\) then\s+raise exception '[^']+' using errcode = '22023';\s+end if;/;
const missing = `select public.decide_manuscript('{"id": "${M}"}'::jsonb)`;

const MUTANTS: Mutant[] = [
  {
    name: 'target check dropped',
    mutate: cut(TARGET_CHECK),
    holds: async (m) => err(await asUser(await deployed(base, two, m), EDITOR, missing)) === CHOOSE,
  },
  {
    name: 'first target chosen silently (no target check, accepted by default)',
    mutate: (s) =>
      cut(
        `if payload->>'to' = 'accepted' then`,
        `if coalesce(payload->>'to', 'accepted') = 'accepted' then`,
      )(cut(TARGET_CHECK)(s)),
    holds: async (m) => {
      const db = await deployed(base, two, m);
      return (
        err(await asUser(db, EDITOR, missing)) === CHOOSE && (await statusOf(db)) === 'in_review'
      );
    },
  },
  {
    name: "rejected's guard (INV-6) dropped",
    mutate: cut(/if not \(goship_n < 2\) then\s+raise exception 'goship:INV-6:[^;]+;\s+end if;/),
    holds: async (m) =>
      /^goship:INV-6:/.test(
        err(await asUser(await deployed(base, two, m), EDITOR, decide(M, 'rejected'))),
      ),
  },
  {
    name: "rejected's source state widened (submitted > rejected)",
    mutate: cut(
      /(set "status" = 'rejected'\s+where id = \(payload->>'id'\)::uuid\s+and "status" in \('in_review')\)/,
      `$1, 'submitted')`,
    ),
    holds: async (m) => {
      const db = await deployed(base, `update public.manuscripts set status = 'submitted'`, m);
      return /cannot move to rejected now/.test(
        err(await asUser(db, EDITOR, decide(M, 'rejected'))),
      );
    },
  },
];

describe(`C3-D1 target mutations (${testEngine()})`, { timeout: 60_000 }, () => {
  for (const x of MUTANTS)
    it(`${x.name}: holds on the output, detected on the mutant`, async () => {
      expect(await x.holds(same)).toBe(true);
      expect(await x.holds(x.mutate)).toBe(false);
    });
});
