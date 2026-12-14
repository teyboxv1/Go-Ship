import { describe, expect, it } from 'vitest';
import main from '../__fixtures__/c3-d3/release-main.json';
import { invariantPlan } from '../compile/invariants';
import { releaseRuns, stateOf, type RunState } from '../test-release-matrix';

/*
 * C3-D3 metamorphic release test (plan §4, §9.7). For every sample run CI generates, the shipped
 * artifacts, the withheld artifacts and every operation's state are compared with main before
 * C3-D3 (`__fixtures__/c3-d3/release-main.json`, generated at 2d82e3d). The only difference
 * allowed is the named release: travel-typed ships its capacity and derived triggers, which makes
 * createBooking run. No hold, no blocked contract and no free operation changes anywhere.
 */

interface Row {
  artifacts: string[];
  withheld: string[];
  state: RunState;
}

const before = main as Record<string, Row>;
const runs = releaseRuns().map(({ name, contract }) => {
  const plan = invariantPlan(contract);
  const row: Row = {
    artifacts: plan.artifacts.map((a) => a.name),
    withheld: plan.withheld.map((w) => w.name),
    state: stateOf(contract),
  };
  return { name, row };
});

const RELEASE = ['goship_capacity_bookings_flight_id', 'goship_derived_bookings_total'];

/** Main's row with the named C3-D3 release applied. */
function expected(name: string): Row {
  const row = before[name]!;
  if (name !== 'travel-typed') return row;
  return { ...row, artifacts: [...row.artifacts, ...RELEASE], withheld: [] };
}

describe('C3-D3 release matrix (plan §4)', () => {
  it('covers every run of main', () => {
    expect(runs.map((r) => r.name)).toEqual(Object.keys(before));
  });

  for (const { name, row } of runs)
    it(`${name}: differs from main only by the named release`, () => {
      expect(row).toEqual(expected(name));
    });

  it('main withheld exactly the released artifacts, and nothing else is withheld anywhere', () => {
    expect(Object.entries(before).filter(([, r]) => r.withheld.length)).toEqual([
      ['travel-typed', before['travel-typed']],
    ]);
    expect(before['travel-typed']!.withheld).toEqual(RELEASE);
    expect(runs.filter((r) => r.row.withheld.length)).toEqual([]);
  });

  it('no operation changes state: travel createBooking was already free (it failed closed)', () => {
    for (const { name, row } of runs) expect(row.state).toEqual(before[name]!.state);
    const tt = runs.find((r) => r.name === 'travel-typed')!.row;
    expect(tt.state.free).toContain('createBooking');
    expect(runs.find((r) => r.name === 'travel')!.row.artifacts).toEqual([]);
  });
});
