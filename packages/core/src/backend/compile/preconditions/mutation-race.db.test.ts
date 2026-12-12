import { describe, expect, it } from 'vitest';
import { countSpec, reviewTestOnly, withPrecondition } from '../../test-fixtures-preconditions';
import { uid } from '../test-db';
import { cut, noTrigger, same, type Mutant } from './mutants';
import { blocked, race, url, type Race } from './race-world';
import { decide, EDITOR, R1, R2, review } from './test-world';

/* C3-C2 lock mutations: each must stop the guarded move from waiting (two Postgres connections). */

const base = reviewTestOnly();
const two = (v: string) => `${review(1, v, R1)}; ${review(2, v, R2)}`;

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
    name: '<= 0: repeatable-read refusal dropped (stale snapshot)',
    mutate: cut(
      /if current_setting\('transaction_isolation'\) = 'repeatable read' then\s+raise exception[^;]+;\s+end if;/,
    ),
    holds: async (m) => {
      const c = withPrecondition(base, 'INV-2', countSpec('<=', 0, ['reject']));
      let refused = false;
      await race(
        c,
        '',
        async (x) => {
          const rr = 'begin isolation level repeatable read';
          await x.b.unsafe(rr).simple();
          await x.as(x.b, null, review(1, 'reject', R1));
          await x.a.unsafe(rr).simple();
          const moving = x.as(x.a, EDITOR, decide()).then(
            () => false,
            () => true,
          );
          await blocked(x);
          await x.b.unsafe('commit').simple();
          refused = await moving;
          await x.a.unsafe('rollback').simple();
        },
        m,
      );
      return refused;
    },
  },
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
