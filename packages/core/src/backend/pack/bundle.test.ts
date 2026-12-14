import { describe, expect, it } from 'vitest';
import type { BackendPack } from '.';
import { backendBundle } from './bundle';

const pack = (paths: string[]) =>
  ({
    stack: { label: 'Own server', reasons: [], testCommand: 'npx vitest run tests' },
    phases: [{ title: 'Database', markdown: '# Phase 1' }],
    files: paths.map((path) => ({ path, content: '' })),
  }) as unknown as BackendPack;

describe('backend README (V1, one starting point)', () => {
  it('says where the files go and that a new database applies only the baseline', () => {
    const files = [
      'server/db/migrations/20000101000030_goship_r3.sql',
      'goship/rollback/r3.sql',
      'server/db/migrations/20000101000091_goship_r9_baseline.sql',
    ];
    const readme = backendBundle(pack(files), 'Tool Library', 'Claude Code')[0]!.content;
    expect(readme).toContain(
      'into the root of your project (the one built from the `tool-library-prompts` phases)',
    );
    expect(readme).toContain(
      'A new database applies only `server/db/migrations/20000101000091_goship_r9_baseline.sql`',
    );
    // The delta files are no longer a copy list a new project follows one by one.
    expect(readme).not.toContain('- `goship/rollback/r3.sql`');
  });
});
