import { describe, expect, it } from 'vitest';
import { reviewTargets } from '../../test-fixtures-preconditions';
import { asUser, testEngine } from '../test-db';
import { AUTHOR, decide, deployed, EDITOR, err, M, R1, R2, review, statusOf } from './test-world';

/*
 * T-TARGET (C3-D1, plan §9.4) on the test-only review compile with a guard on each of
 * decideManuscript's two targets: INV-2 on in_review > accepted (two accept reviews), INV-6 on
 * in_review > rejected (fewer than two). Every case calls the generated function as a real
 * caller (PGlite locally, Postgres 16 in CI). The target is the caller's: it must be one the
 * operation declares, and each target runs only its own source states, roles and guards.
 */

const c = reviewTargets();
const CHOOSE = 'Choose what this Manuscript moves to: accepted, rejected';
const RULE_2 = 'goship:INV-2: Two accept reviews before accepting';
const RULE_6 = 'goship:INV-6: TEST ONLY: reject only while fewer than two reviews accept';
const call = (payload: Record<string, unknown>) =>
  `select public.decide_manuscript('${JSON.stringify(payload)}'::jsonb)`;
const two = `${review(1, 'accept', R1)}; ${review(2, 'accept', R2)}`;
/** The editor's rows of `sql` (rolled back), or the error. */
async function rowsOf(db: Parameters<typeof asUser>[0], sql: string) {
  const r = await asUser(db, EDITOR, sql);
  return 'error' in r ? r : r.rows;
}

describe(`T-TARGET decideManuscript, two targets (${testEngine()})`, { timeout: 60_000 }, () => {
  it('a missing, unsupported or forged target is refused (22023) and nothing moves', async () => {
    const db = await deployed(c, two);
    try {
      const refusals = [
        { id: M },
        { id: M, to: '' },
        { id: M, to: 'withdrawn' },
        // States of the machine the operation does not move to, a number, a list, an object.
        { id: M, to: 'submitted' },
        { id: M, to: 'in_review' },
        { id: M, to: 'ACCEPTED' },
        { id: M, to: 1 },
        { id: M, to: ['accepted'] },
        { id: M, to: { to: 'accepted' } },
      ];
      for (const p of refusals) expect(err(await asUser(db, EDITOR, call(p)))).toBe(CHOOSE);
      expect(await statusOf(db)).toBe('in_review');
    } finally {
      await db.close();
    }
  });

  it('each target runs only its own guard: INV-2 never on rejected, INV-6 never on accepted', async () => {
    const none = await deployed(c);
    const both = await deployed(c, two);
    try {
      // No accept review: accepting is refused by INV-2, rejecting is allowed (INV-6 holds).
      expect(err(await asUser(none, EDITOR, decide(M, 'accepted')))).toBe(RULE_2);
      // (A select's affected-row count differs by engine: only its rows are compared.)
      expect(await rowsOf(none, `${decide(M, 'rejected')} ->> 'status' as s`)).toEqual([
        { s: 'rejected' },
      ]);
      // Two accept reviews: the opposite.
      expect(err(await asUser(both, EDITOR, decide(M, 'rejected')))).toBe(RULE_6);
      expect(await rowsOf(both, `${decide(M, 'accepted')} ->> 'status' as s`)).toEqual([
        { s: 'accepted' },
      ]);
    } finally {
      await none.close();
      await both.close();
    }
  });

  it('each target needs its own source state (P0001), checked on the stored row', async () => {
    const db = await deployed(c, `${two}; update public.manuscripts set status = 'submitted'`);
    try {
      for (const to of ['accepted', 'rejected'])
        expect(err(await asUser(db, EDITOR, decide(M, to)))).toBe(
          `Not allowed: this Manuscript cannot move to ${to} now`,
        );
      expect(await statusOf(db)).toBe('submitted');
    } finally {
      await db.close();
    }
  });

  it('C2 checks are unchanged: role, sign-in and row scope come before any rule result', async () => {
    const db = await deployed(c, two);
    try {
      for (const to of ['accepted', 'rejected']) {
        expect(err(await asUser(db, R1, decide(M, to)))).toBe('Only Editor can do this');
        expect(err(await asUser(db, null, decide(M, to)))).toMatch(/permission denied/);
        expect(err(await asUser(db, EDITOR, decide(Unknown, to)))).toBe('Not found or not yours');
      }
      // A forged target on a row the caller cannot see says nothing about the row.
      expect(err(await asUser(db, EDITOR, call({ id: Unknown, to: 'x' })))).toBe(CHOOSE);
    } finally {
      await db.close();
    }
  });

  it('a move writes only its own state field, whatever else the request names', async () => {
    const db = await deployed(c, two);
    try {
      const before = await db.query(`select * from public.manuscripts order by id`);
      const forged = call({
        id: M,
        to: 'accepted',
        status: 'rejected',
        title: 'forged',
        author_id: R1,
        authorId: R1,
      });
      const r = await rowsOf(
        db,
        `${forged}; select title, abstract, author_id::text as a, status from public.manuscripts where id = '${M}'`,
      );
      expect(r).toEqual([{ title: 'T', abstract: 'A', a: AUTHOR, status: 'accepted' }]);
      // asUser rolls back: the stored rows are exactly as before.
      expect(await db.query(`select * from public.manuscripts order by id`)).toEqual(before);
    } finally {
      await db.close();
    }
  });
});

const Unknown = '00000000-0000-4000-8000-000000000999';
