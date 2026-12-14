import { backendContent } from '@go-ship/content';
import type { BackendPhaseId, ProjectSnapshot } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { junitRun, packOf, snapshotOf } from '../evidence/test-evidence';
import { reviewTestOnly } from '../test-fixtures-preconditions';
import { runBackendCheck } from './run';

/*
 * T-INV-1 (fix plan §C3): an unimplemented or unproven critical rule can't be reported as checked.
 * Review's INV-2 (≥2 accepting reviews before acceptance) compiles as a precondition in the
 * test-only release; Build Check reads the project and a JUnit run of the TypeScript suite.
 */

const PHASES: BackendPhaseId[] = ['data', 'operations', 'flows', 'hardening', 'connect'];
const c = reviewTestOnly('typescript');
const { files, manifest } = packOf(c, 'typescript', backendContent.runtime);
const tags = manifest.rules.filter((r) => r.generation === 'bound').map((r) => r.tag);
const names = [
  '[goship r1] revision check > refuses to serve (503) when the database ledger is at another revision',
  ...tags.map(
    (t) => `${t} decideManuscript: refused (422 rule_broken) when false; allowed when true`,
  ),
  ...Array.from({ length: manifest.tests }, (_, i) => `operation case ${i}`),
];

const check = (testOutput: string, snapshot: ProjectSnapshot = snapshotOf(files), phase = 5) =>
  runBackendCheck({
    id: 'bc_1',
    projectId: 'prj_1',
    projectName: 'review',
    toolName: 'Claude Code',
    contract: c,
    revision: 1,
    phases: PHASES.map((id) => ({ id, title: id, summary: '', markdown: `# ${id}` })),
    shipped: files,
    testCount: manifest.tests,
    snapshot,
    phase,
    testOutput,
    now: '2026-12-14T00:00:00Z',
    manifest,
    artifacts: 'not_validated',
  });
const rule = (b: ReturnType<typeof check>, id: string) =>
  b.items.find((x) => x.title.includes(`${id}:`) && x.id.startsWith('rule-'));

describe('T-INV-1: Build Check never reports an unproven critical rule as checked', () => {
  it('INV-2 is bound in the TypeScript pack (precondition, tag in contract.json)', () => {
    expect(manifest.rules.find((r) => r.id === 'INV-2')?.generation).toBe('bound');
  });

  it('every other test passed but [INV-2] is absent → not verified, readiness blocked', () => {
    const b = check(junitRun(names.filter((n) => !n.startsWith('[INV-2]'))));
    expect(b.evidence?.rules.find((r) => r.id === 'INV-2')?.state).toBe('not_verified');
    expect(rule(b, 'INV-2')?.status).toBe('not_verified');
    expect(b.evidence?.readiness.state).toBe('blocked');
    expect(b.fixPrompt).toMatch(/## Then prove these[\s\S]*Critical rule not verified: INV-2/);
  });

  it('[INV-2] skipped (todo) → still not verified', () => {
    const b = check(junitRun(names, { skip: /^\[INV-2\]/ }));
    expect(rule(b, 'INV-2')?.status).toBe('not_verified');
  });

  it('[INV-2] passing, but the test file differs from the manifest → failed', () => {
    const snap = snapshotOf(
      files.map((f) =>
        f.path === 'tests/precondition-cases.ts' ? { ...f, content: `${f.content}\n// edited` } : f,
      ),
    );
    const b = check(junitRun(names), snap);
    expect(rule(b, 'INV-2')?.status).toBe('failed');
    expect(b.items.find((x) => x.id === 'test-binding')).toMatchObject({
      status: 'failed',
      paths: ['tests/precondition-cases.ts'],
    });
    expect(b.passed).toBe(false);
  });

  it('output from another contract revision → failed', () => {
    const b = check(junitRun(names).replace(/\[goship r1\]/, '[goship r2]'));
    expect(rule(b, 'INV-2')?.status).toBe('failed');
    expect(b.items.find((x) => x.id === 'test-binding')?.status).toBe('failed');
  });

  it('a plain-text summary → not verified, never passed', () => {
    const b = check(' Test Files  4 passed (4)\n      Tests  40 passed (40)');
    expect(rule(b, 'INV-2')?.status).toBe('not_verified');
    expect(b.items.find((x) => x.id === 'test-binding')?.status).toBe('not_verified');
  });

  it('a short count → the test item fails', () => {
    const b = check(junitRun(names.slice(0, manifest.tests - 1)), snapshotOf(files), 1);
    expect(b.items.find((x) => x.id === 'pgtap-results')?.status).toBe('failed');
  });

  it('a complete run reports INV-2 (imported evidence), and the final message stays honest', () => {
    const b = check(junitRun(names));
    expect(rule(b, 'INV-2')).toMatchObject({ status: 'passed', evidence: 'imported' });
    // The SQL gate does not exist for own-server stacks, and review still holds operations.
    expect(b.evidence?.readiness.state).toBe('blocked');
    expect(`${b.fixPrompt}\n${JSON.stringify(b.evidence)}`).not.toMatch(
      /\b(is|are|was) verified\b|\bsecure\b|production-ready/i,
    );
  });
});
