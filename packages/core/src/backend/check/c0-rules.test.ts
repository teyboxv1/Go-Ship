import { backendContent, findToolProfile } from '@go-ship/content';
import type { ProjectSnapshot } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { emitterFor } from '../stacks';
import { compileSample, packOf } from '../test-compile';
import { grove, review } from '../test-fixtures-unfamiliar';
import { contractBlocked, withoutHeld } from '../validate';
import { runBackendCheck } from './run';

const CLAUDE_CODE = findToolProfile('claude-code')!;

/* T-INV-0 (fix plan §6): C0 containment of unenforced critical rules. */

describe('T-INV-0: unenforced critical rules', () => {
  it('grove R1 (constraint @ Pledge(sapling), no unique) is failed and blocks the pack', () => {
    const c = compileSample(grove);
    const f = contractBlocked(c).find((x) => x.code === 'invariant-unenforced');
    expect(f).toMatchObject({ status: 'failed', subject: 'INV-1' });
    expect(packOf(c, backendContent, CLAUDE_CODE).phases).toEqual([]);
  });

  it('review R5 (critical service rule) stays not_verified whatever the done flag and tests say', () => {
    const c = compileSample(review, 'typescript');
    const pack = packOf(c, backendContent, CLAUDE_CODE);
    expect(pack.phases.length).toBeGreaterThan(1);
    // The coding tool "finished" every rule file and every test passed.
    const files = pack.files.map((x) => ({
      path: x.path,
      content: x.content.replace(/done\s*=\s*false/g, 'done = true').replace(/\/\/ TODO.*$/gm, ''),
    }));
    const snapshot: ProjectSnapshot = { files, dependencies: {}, skipped: 0, truncated: false };
    const testCount = emitterFor('typescript')!.testCount(withoutHeld(c));
    const output = ` Test Files  1 passed (1)\n      Tests  ${testCount} passed (${testCount})`;
    const run = (phase: number, phases = pack.phases) =>
      runBackendCheck({
        id: 'bc',
        projectId: 'p',
        projectName: 'Review',
        toolName: 'Claude Code',
        contract: c,
        revision: 1,
        phases,
        shipped: pack.files,
        testCount,
        snapshot,
        phase,
        testOutput: output,
        now: '2026-12-04T00:00:00Z',
      });
    const checks = pack.phases.map((_, i) => run(i + 1));
    const ops = checks.find((x) => x.phaseId === 'operations')!;
    const item = ops.items.find((x) => x.id === 'rule-unverified' && x.title.includes('INV-5'));
    expect(item?.status).toBe('not_verified');
    for (const x of checks.slice(checks.indexOf(ops))) {
      expect(x.summary).not.toMatch(/passes|ready/);
      expect(x.fixPrompt).not.toMatch(/All \d+ backend phases .* pass/);
    }
    // The last phase of a pack whose phases all pass: the final message.
    const upTo = pack.phases.findIndex((p) => p.id === 'hardening') + 1;
    const last = run(upTo, pack.phases.slice(0, upTo));
    expect(last.passed).toBe(true);
    expect(last.fixPrompt).not.toMatch(/All \d+ backend phases .* pass/);
    expect(last.fixPrompt).toMatch(/INV-5 \(R5\): No self-review/);
    expect(last.fixPrompt).toMatch(/not ready to go live/);
  });
});
