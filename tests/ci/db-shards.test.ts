import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { planShards, toRelative } from '../../scripts/ci/db-shards.mjs';

const { weights } = JSON.parse(
  readFileSync(new URL('../../scripts/ci/db-test-weights.json', import.meta.url), 'utf8'),
) as {
  weights: Record<string, number>;
};
const files = Object.keys(weights);

describe('PGlite DB test shard plan', () => {
  it('partitions every file exactly once, deterministically', () => {
    const shards = planShards(files, weights, 4);
    expect(shards).toHaveLength(4);
    expect(shards.flat().sort()).toEqual([...files].sort());
    expect(planShards([...files].reverse(), weights, 4)).toEqual(shards);
  });

  it('balances the measured weights (slowest shard within 10% of the ideal)', () => {
    const shards = planShards(files, weights, 4);
    const totals = shards.map((s) => s.reduce((t, f) => t + Math.max(weights[f], 100), 0));
    const ideal = totals.reduce((a, b) => a + b, 0) / 4;
    expect(Math.max(...totals)).toBeLessThan(ideal * 1.1);
  });

  it('plans a new file without a weight (median) instead of dropping it', () => {
    const shards = planShards([...files, 'packages/core/src/new-thing.db.test.ts'], weights, 4);
    expect(shards.flat()).toContain('packages/core/src/new-thing.db.test.ts');
    expect(shards.flat()).toHaveLength(files.length + 1);
  });

  it('refuses duplicates, filter-ambiguous paths and bad counts', () => {
    expect(() => planShards(['a.db.test.ts', 'a.db.test.ts'], {}, 2)).toThrow(/duplicate/);
    expect(() => planShards(['x/a.db.test.ts', 'y/x/a.db.test.ts'], {}, 2)).toThrow(/ambiguity/);
    expect(() => planShards(files, weights, 0)).toThrow(/count/);
  });

  it('makes runner paths repo-relative', () => {
    expect(
      toRelative(
        '/home/runner/work/Go-Ship/Go-Ship/packages/a.ts',
        '/home/runner/work/Go-Ship/Go-Ship',
      ),
    ).toBe('packages/a.ts');
    expect(toRelative('C:\\r\\packages\\a.ts', 'C:\\r')).toBe('packages/a.ts');
  });
});
