// The evidence of a scoped run never reads as a full CI pass, and its verdict counts a check that
// could not run as not passed.
import { describe, expect, it } from 'vitest';
import type { CheckResult } from './run-scoped';
import { markdown, NOT_FULL, verdictOf, type Evidence } from './scope-evidence';

const r = (status: CheckResult['status']): CheckResult => ({
  id: status,
  label: status,
  status,
  secs: 1,
});

describe('scoped evidence', () => {
  it('passes only when every check that ran passed and none was blocked', () => {
    expect(verdictOf([r('PASS'), r('PASS')])).toBe('PASS');
    expect(verdictOf([r('PASS'), r('MANUAL')])).toBe('PASS'); // listed as pending in the record
    expect(verdictOf([r('PASS'), r('BLOCKED')])).toBe('INCOMPLETE');
    expect(verdictOf([r('MANUAL')])).toBe('INCOMPLETE');
    expect(verdictOf([r('PASS'), r('FAIL'), r('BLOCKED')])).toBe('FAIL');
  });

  it('records commit, files, scope and why, checks run and checks excluded, and says it is not full CI', () => {
    const e: Evidence = {
      kind: 'scoped-verification',
      notice: NOT_FULL,
      verdict: 'PASS',
      commit: { head: 'abc123', snapshot: 'abc123', uncommittedChangesIncluded: false },
      base: { ref: 'origin/main', mergeBase: 'def4567890' },
      changedFiles: [{ path: 'apps/marketing/src/a.tsx', status: 'M' }],
      scopes: [
        {
          scope: 'marketing',
          label: 'marketing frontend',
          why: 'marketing site',
          files: ['apps/marketing/src/a.tsx'],
        },
      ],
      checks: [
        { ...r('PASS'), label: 'vitest --project marketing', tests: '3 files, 20 tests passed' },
      ],
      excluded: [{ label: 'CI job laravel', why: 'no compiler change' }],
      vitestWorkers: 7,
      totalSeconds: 90,
    };
    const md = markdown(e);
    for (const part of [
      'NOT a full CI pass',
      '`abc123`',
      'apps/marketing/src/a.tsx',
      'marketing site',
      'vitest --project marketing',
      'CI job laravel',
      'no compiler change',
    ])
      expect(md).toContain(part);
  });
});
