import { describe, expect, it } from 'vitest';
import { BYTES_PER_WORKER, chooseWorkers, OVERRIDE_VAR, withWorkers } from './workers';

const GB = 1024 ** 3;

describe('local vitest worker cap', () => {
  it('caps a 20-thread, 16 GB machine by memory instead of using 19 workers', () => {
    const c = chooseWorkers({ cpus: 20, totalBytes: 15.7 * GB, env: {} });
    expect(c.workers).toBe(7);
    expect(c.why).toMatch(/would be 19/);
  });

  it("keeps vitest's own default when memory is not the limit (GitHub's 4 vCPU, 16 GB)", () => {
    expect(chooseWorkers({ cpus: 4, totalBytes: 16 * GB, env: {} }).workers).toBe(3);
  });

  it('never goes below one worker', () => {
    expect(chooseWorkers({ cpus: 1, totalBytes: BYTES_PER_WORKER / 2, env: {} }).workers).toBe(1);
  });

  it('lets the owner choose, and an explicit VITEST_MAX_WORKERS always wins', () => {
    const big = { cpus: 32, totalBytes: 64 * GB };
    expect(chooseWorkers({ ...big, env: { [OVERRIDE_VAR]: '12' } }).workers).toBe(12);
    expect(
      chooseWorkers({ ...big, env: { [OVERRIDE_VAR]: '12', VITEST_MAX_WORKERS: '2' } }).workers,
    ).toBe(2);
  });

  it('refuses a malformed override instead of guessing', () => {
    for (const bad of ['0', '-1', 'four', '2.5', ''])
      expect(() =>
        chooseWorkers({ cpus: 8, totalBytes: 16 * GB, env: { [OVERRIDE_VAR]: bad } }),
      ).toThrow(OVERRIDE_VAR);
  });

  it('puts the cap into a step environment without dropping other variables', () => {
    const env = withWorkers({ PATH: '/bin', CI: 'true' }, { workers: 5, why: '' });
    expect(env).toEqual({ PATH: '/bin', CI: 'true', VITEST_MAX_WORKERS: '5' });
  });
});
