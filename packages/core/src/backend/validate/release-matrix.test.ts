import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import MAIN from '../__fixtures__/c3-d2/matrix-main.json';
import { releaseRuns, stateOf, type RunState } from '../test-release-matrix';
import { validateContract } from './index';

/*
 * C3-D2 metamorphic release test (plan §4, §9.6). Every operation and contract state of every CI
 * sample run is compared with `main` before C3-D2 (1b9a346, pinned in matrix-main.json). The only
 * differences allowed are the ones this release list names, each with its reason; any other
 * difference fails. No operation may become executable.
 */

const RELEASES: Record<string, { unblocked: string[]; ruleHoldDropped: string[]; why: string }> = {
  'workflow-typed': {
    unblocked: [
      'invariant-unenforced:INV-1',
      'invariant-unenforced:INV-2',
      'invariant-unenforced:INV-4',
    ],
    ruleHoldDropped: ['defineState', 'saveVersion', 'approveVersion'],
    why: 'INV-1 (immutable trigger), INV-2 and INV-4 (unique) ship with goship markers and bound [INV-n] refusal cases',
  },
  'grove-typed': {
    unblocked: ['invariant-unenforced:INV-1'],
    ruleHoldDropped: ['pledgeSapling'],
    why: 'INV-1 (partial unique while active) ships with its goship marker and bound [INV-1] refusal case',
  },
};

const main = (MAIN as { runs: Record<string, RunState> }).runs;
const runs = releaseRuns();

/** main's state with this checkpoint's named releases applied. */
function expected(name: string): RunState {
  const before = main[name]!;
  const r = RELEASES[name];
  if (!r) return before;
  const held = Object.fromEntries(
    Object.entries(before.held).map(([op, codes]) => [
      op,
      r.ruleHoldDropped.includes(op)
        ? codes.filter((c) => c !== 'critical-rule-unenforced')
        : codes,
    ]),
  );
  return {
    blocked: before.blocked.filter((b) => !r.unblocked.includes(b)),
    held,
    free: before.free,
  };
}

describe('C3-D2 operation release matrix (metamorphic, against main)', () => {
  it('covers every CI sample run, and no other', () => {
    expect(runs.map((r) => r.name).sort()).toEqual(Object.keys(main).sort());
  });

  for (const { name, contract } of runs)
    it(`${name}: differs from main only by the named releases`, () => {
      expect(stateOf(contract)).toEqual(expected(name));
    });

  it('no operation becomes executable, and every released rule hold leaves another hold', () => {
    for (const { name, contract } of runs) {
      expect(stateOf(contract).free).toEqual(main[name]!.free);
      for (const op of RELEASES[name]?.ruleHoldDropped ?? [])
        expect(stateOf(contract).held[op]!.length).toBeGreaterThan(0);
    }
  });

  it('huddle and every other blocked contract stay blocked; travel createBooking is unchanged', () => {
    const byName = new Map(runs.map((r) => [r.name, stateOf(r.contract)]));
    expect(byName.get('huddle-typed')!.blocked).toEqual(['invariant-unenforced:INV-3']);
    const blocked = [...byName].filter(([, s]) => s.blocked.length).map(([n]) => n);
    expect(blocked).toEqual(['huddle-typed']);
    for (const n of ['travel', 'travel-typed']) {
      expect(byName.get(n)!.free).toContain('createBooking');
      expect(byName.get(n)).toEqual(main[n]);
    }
  });
});

/** Breaks the drafted typed spec of these rules (they become unresolved), then re-validates. */
const untype = (c: BackendContractContent, ids: string[]) =>
  validateContract({
    ...c,
    validation: [],
    invariants: c.invariants.map((v) =>
      ids.includes(v.id) && v.drafted ? { ...v, drafted: { ...v.drafted, spec: '-' } } : v,
    ),
  });

describe('C3-D2 one rule at a time (plan §4)', () => {
  const wf = runs.find((r) => r.name === 'workflow-typed')!.contract;
  const released = ['INV-1', 'INV-2', 'INV-4'];

  for (const id of released)
    it(`workflow: releasing only ${id} keeps the others blocking and every operation held`, () => {
      const others = released.filter((x) => x !== id);
      const s = stateOf(untype(wf, others));
      expect(s.blocked).toEqual(others.map((x) => `invariant-unenforced:${x}`));
      expect(s.free).toEqual([]);
    });

  it('workflow: with no rule released it is exactly main', () => {
    expect(stateOf(untype(wf, released))).toEqual(main['workflow-typed']);
  });
});
