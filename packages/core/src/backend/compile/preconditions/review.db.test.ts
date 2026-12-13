import { describe, expect, it } from 'vitest';
import { reviewTestOnly } from '../../test-fixtures-preconditions';
import { asUser, testEngine } from '../test-db';
import {
  AUTHOR,
  decide,
  deployed,
  EDITOR,
  err,
  M,
  ok,
  R1,
  R2,
  review,
  statusOf,
  submit,
} from './test-world';

/*
 * T-PRE (C3-C2 §4, §8.1–8.2, §8.5, §8.7) on the test-only review compile (its two guarded
 * operations generated anyway; Go Ship ships them held). Every case calls the generated function
 * as a real `authenticated` caller (PGlite locally, Postgres 16 in CI).
 *  - INV-2 count: `decideManuscript in_review>accepted` needs two `accept` reviews.
 *  - INV-5 actor: `submitReview` refuses the manuscript's own author.
 */

const c = reviewTestOnly();
const RULE_2 = 'goship:INV-2: Two accept reviews before accepting';
const RULE_5 = 'goship:INV-5: No self-review';

describe(
  `T-PRE review INV-2 (count >= 2), decideManuscript (${testEngine()})`,
  { timeout: 60_000 },
  () => {
    it('fewer than two accept reviews: refused (23514), before the write; two: allowed', async () => {
      const db = await deployed(c);
      try {
        const none = await asUser(db, EDITOR, decide());
        expect(err(none)).toBe(RULE_2);
        // A reject (and a revise) review does not count; one accept is not two.
        await db.exec(`${review(1, 'accept', R1)}; ${review(2, 'reject', R2)}`);
        expect(err(await asUser(db, EDITOR, decide()))).toBe(RULE_2);
        expect(await statusOf(db)).toBe('in_review');
        await db.exec(review(3, 'accept', AUTHOR));
        const two = await asUser(db, EDITOR, `${decide()} ->> 'status'`);
        expect(two, err(two)).toMatchObject({ rows: [{ '?column?': 'accepted' }] });
      } finally {
        await db.close();
      }
    });

    it('the caller scope comes first: no rule result on a row the caller may not move', async () => {
      const db = await deployed(c);
      try {
        // A reviewer is not an editor; a missing manuscript is "Not found", never the rule.
        expect(err(await asUser(db, R1, decide()))).toBe('Only Editor can do this');
        expect(err(await asUser(db, EDITOR, decide('00000000-0000-4000-8000-000000000999')))).toBe(
          'Not found or not yours',
        );
        expect(err(await asUser(db, null, decide()))).toMatch(/permission denied/);
      } finally {
        await db.close();
      }
    });

    it('the refusal carries no count, stored value or user id (§8.7)', async () => {
      const db = await deployed(c, review(1, 'accept', R1));
      try {
        const e = err(await asUser(db, EDITOR, decide()));
        expect(e).toBe(RULE_2);
        // Only the rule's tag and statement: no number (the count, n), no id, no stored verdict.
        expect(e.replace('goship:INV-2', '')).not.toMatch(/\d|[0-9a-f]{8}-|revise|reject/);
      } finally {
        await db.close();
      }
    });

    it('a direct table move to accepted is refused: the function is the only path (§8.5)', async () => {
      const db = await deployed(c);
      try {
        const move = `update public.manuscripts set status = 'accepted' where id = '${M}' returning id`;
        expect(ok(await asUser(db, EDITOR, move))).toBe(false);
        expect(ok(await asUser(db, AUTHOR, move))).toBe(false);
        expect(await statusOf(db)).toBe('in_review');
      } finally {
        await db.close();
      }
    });
  },
);

describe(
  `T-PRE review INV-5 (actor is-not author), submitReview (${testEngine()})`,
  { timeout: 60_000 },
  () => {
    it('the author is refused (23514); another reviewer is allowed', async () => {
      const db = await deployed(c);
      try {
        expect(err(await asUser(db, AUTHOR, submit({ manuscript: M })))).toBe(RULE_5);
        const other = await asUser(db, R1, `${submit({ manuscript: M })} ->> 'reviewer_id'`);
        expect(other, err(other)).toMatchObject({ rows: [{ '?column?': R1 }] });
      } finally {
        await db.close();
      }
    });

    it('forged request values never become the identity or the author (§8.2)', async () => {
      const db = await deployed(c);
      try {
        const forged = {
          manuscript: M,
          reviewer: R1,
          reviewerId: R1,
          reviewer_id: R1,
          authorId: R2,
          author_id: R2,
        };
        expect(err(await asUser(db, AUTHOR, submit(forged)))).toBe(RULE_5);
        const count = await db.query(`select count(*)::int as n from public.reviews`);
        expect(count.rows[0]).toEqual({ n: 0 });
      } finally {
        await db.close();
      }
    });

    it('null or missing identities fail closed (§8.1)', async () => {
      const db = await deployed(c);
      try {
        // The stored author is unknown (null): `is-not` never passes on a null.
        await db.exec(`update public.manuscripts set author_id = null where id = '${M}'`);
        expect(err(await asUser(db, R1, submit({ manuscript: M })))).toBe(RULE_5);
        // No manuscript named: nothing to compare, refused (never a review of nothing).
        expect(err(await asUser(db, R1, submit({})))).toMatch(/goship:INV-5|null value/);
        // A manuscript that does not exist: "Not found" first, never the rule.
        const missing = '00000000-0000-4000-8000-000000000999';
        expect(err(await asUser(db, R1, submit({ manuscript: missing })))).toBe(
          'Not found: a Manuscript you may not see',
        );
        expect(err(await asUser(db, null, submit({ manuscript: M })))).toMatch(/permission denied/);
      } finally {
        await db.close();
      }
    });

    it('a direct insert cannot skip the check (no table grant since R-D; the trigger still guards, §8.5)', async () => {
      const db = await deployed(c);
      try {
        const own = `insert into public.reviews (manuscript_id, verdict, score) values ('${M}', 'accept', 5) returning id`;
        // R-D: submitReview is a function, so the table takes no direct insert (privilege).
        expect(err(await asUser(db, R1, own))).toBe('permission denied for table reviews');
        // Behind the grant main gave (re-added in this test database only), the trigger refuses.
        await db.exec(
          'grant insert (manuscript_id, verdict, score) on public.reviews to authenticated',
        );
        expect(err(await asUser(db, AUTHOR, own))).toBe(
          'goship:INV-5: reviews rows are created only through their operation',
        );
        expect(err(await asUser(db, R1, own))).toMatch(/goship:INV-5/);
      } finally {
        await db.close();
      }
    });
  },
);
