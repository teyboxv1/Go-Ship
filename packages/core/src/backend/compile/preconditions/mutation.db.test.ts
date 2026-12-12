import { describe, expect, it } from 'vitest';
import {
  countSpec,
  reviewTestOnly,
  withPrecondition,
  withSecondMove,
} from '../../test-fixtures-preconditions';
import { asUser, testEngine, uid } from '../test-db';
import { blocked, race, url, type Race } from './race-world';
import { AUTHOR, decide, deployed, EDITOR, err, M, ok, R1, R2, review, submit } from './test-world';

/*
 * C3-C2 mutations (§8.4, §8.7): each breaks one part of the generated SQL; its check must hold on
 * the real output and fail on the mutant. A survivor would mean no test protects that part.
 */

type Mutate = (sql: string) => string;
type Mutant = { name: string; mutate: Mutate; holds: (m: Mutate) => Promise<boolean> };

const base = reviewTestOnly();
const same: Mutate = (s) => s;
const cut =
  (from: string | RegExp, to = ''): Mutate =>
  (s) => {
    const out = s.replace(from, to);
    if (out === s) throw new Error(`mutation did not apply: ${String(from)}`);
    return out;
  };
/** Drops a trigger the migration creates (and its comment). */
const noTrigger =
  (name: string): Mutate =>
  (s) =>
    cut(new RegExp(`create trigger "${name}"[^;]+;`))(s).replace(
      new RegExp(`comment on trigger "${name}"[^;]+;`),
      '',
    );
const two = (v: string) => `${review(1, v, R1)}; ${review(2, v, R2)}`;
const REFUSED_2 = /^goship:INV-2:/;
const MOVE_GUARD =
  /if exists \(select 1 from public\."manuscripts" where id = \(payload->>'id'\)::uuid and "status" = 'in_review'\) then/;
const AUTHOR_READ =
  /select s0\."author_id"::text into goship_pre from public\."manuscripts" s0 where s0\.id = \(payload->>'manuscript'\)::uuid for share;/;

const MUTANTS: Mutant[] = [
  {
    name: 'INV-2 check dropped',
    mutate: cut(/if not \(goship_n >= 2\) then\s+raise exception 'goship:INV-2:[^;]+;\s+end if;/),
    holds: async (m) =>
      REFUSED_2.test(err(await asUser(await deployed(base, '', m), EDITOR, decide()))),
  },
  {
    name: '>= 2 became > 2',
    mutate: cut('goship_n >= 2', 'goship_n > 2'),
    holds: async (m) => ok(await asUser(await deployed(base, two('accept'), m), EDITOR, decide())),
  },
  {
    name: 'state filter (verdict in accept) removed',
    mutate: cut(` and c."verdict" in ('accept')`),
    holds: async (m) =>
      REFUSED_2.test(err(await asUser(await deployed(base, two('reject'), m), EDITOR, decide()))),
  },
  {
    name: 'every move guarded (from-state filter removed, §8.6)',
    mutate: cut(MOVE_GUARD, 'if true then'),
    holds: async (m) => {
      const extra = `update public.manuscripts set status = 'submitted'`;
      return ok(await asUser(await deployed(withSecondMove(base), extra, m), EDITOR, decide()));
    },
  },
  {
    name: 'author read from the request body',
    mutate: cut(AUTHOR_READ, `goship_pre := payload->>'authorId';`),
    holds: async (m) => {
      const r = await asUser(
        await deployed(base, '', m),
        AUTHOR,
        submit({ manuscript: M, authorId: R1 }),
      );
      return /^goship:INV-5:/.test(err(r));
    },
  },
  {
    name: 'direct insert guard (_api) dropped',
    mutate: noTrigger('goship_pre_reviews_inv_5_api'),
    holds: async (m) => {
      const insert = `insert into public.reviews (manuscript_id, verdict, score) values ('${M}', 'accept', 5)`;
      const r = await asUser(await deployed(base, '', m), R1, insert);
      return /goship:INV-5: reviews rows are created only through their operation/.test(err(r));
    },
  },
  {
    name: 'direct move guard (_api) dropped',
    mutate: noTrigger('goship_pre_manuscripts_inv_2_api'),
    holds: async (m) => {
      const db = await deployed(
        base,
        `grant update (status) on public.manuscripts to authenticated`,
        m,
      );
      const r = await asUser(db, EDITOR, `update public.manuscripts set status = 'accepted'`);
      return /goship:INV-2: manuscripts.status moves to accepted only through its operation/.test(
        err(r),
      );
    },
  },
];

/** B's open change of the counted rows must make the guarded move on A wait. */
async function waits(x: Race, change: string) {
  await x.a.unsafe('begin').simple();
  await x.b.unsafe('begin').simple();
  await x.as(x.b, null, change);
  const moving = x.as(x.a, EDITOR, decide()).catch(() => undefined);
  const got = await blocked(x);
  await x.b.unsafe('rollback').simple();
  await moving;
  await x.a.unsafe('rollback').simple();
  return got;
}

const RACE_MUTANTS: Mutant[] = [
  {
    name: '>= 2: counted rows not locked (for share removed)',
    mutate: cut(' for share of c'),
    holds: async (m) => {
      let got = false;
      await race(
        base,
        two('accept'),
        async (x) => {
          got = await waits(
            x,
            `update public.reviews set verdict = 'reject' where id = '${uid(201)}'`,
          );
        },
        m,
      );
      return got;
    },
  },
  {
    name: '<= 0: child-side lock trigger dropped',
    mutate: noTrigger('goship_pre_manuscripts_inv_2_lock'),
    holds: async (m) => {
      const c = withPrecondition(base, 'INV-2', countSpec('<=', 0, ['reject']));
      let got = false;
      await race(
        c,
        review(1, 'accept', R1),
        async (x) => {
          // An insert already waits on its foreign key; a verdict change waits only on this trigger.
          got = await waits(
            x,
            `update public.reviews set verdict = 'reject' where id = '${uid(201)}'`,
          );
        },
        m,
      );
      return got;
    },
  },
];

describe(`C3-C2 precondition mutations (${testEngine()})`, { timeout: 60_000 }, () => {
  for (const x of MUTANTS)
    it(`${x.name}: holds on the output, detected on the mutant`, async () => {
      expect(await x.holds(same)).toBe(true);
      expect(await x.holds(x.mutate)).toBe(false);
    });
});

describe.skipIf(!url)(
  'C3-C2 lock mutations (postgres, two connections)',
  { timeout: 60_000 },
  () => {
    for (const x of RACE_MUTANTS)
      it(`${x.name}: the move waits on the output, not on the mutant`, async () => {
        expect(await x.holds(same)).toBe(true);
        expect(await x.holds(x.mutate)).toBe(false);
      });
  },
);
