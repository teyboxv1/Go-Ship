import { describe, expect, it } from 'vitest';

// TEMPORARY (ci-test E, disposable): a failing DB test must fail its PGlite shard and ci-gate.
describe('ci failure injection', () => {
  it('fails on purpose', () => {
    expect(1 + 1).toBe(3);
  });
});
