// Shared dependency files: a manifest or lockfile change is scoped only when it is plainly
// explained; anything else needs the full CI.
import { describe, expect, it } from 'vitest';
import { lockfileChange, manifestChange } from './scope-manifest';
import { changeOf, planOf } from './scope-fixture.test-helper';

const LOCK = `lockfileVersion: '9.0'

importers:

  .:
    devDependencies:
      vitest:
        specifier: ^5.0.5
        version: 5.0.5

  apps/marketing:
    dependencies:
      next:
        specifier: ~16.4.6
        version: 16.4.6

  apps/web:
    dependencies:
      next:
        specifier: ~16.4.6
        version: 16.4.6

packages:

  next@16.4.6:
    resolution: {integrity: sha512-a}

snapshots:

  next@16.4.6: {}
`;
const ADDED = LOCK.replace(
  '        version: 16.4.6\n\n  apps/web:',
  '        version: 16.4.6\n      clsx:\n        specifier: ^2.1.1\n        version: 2.1.1\n\n  apps/web:',
)
  .replace('packages:\n', 'packages:\n\n  clsx@2.1.1:\n    resolution: {integrity: sha512-c}\n')
  .replace('snapshots:\n', 'snapshots:\n\n  clsx@2.1.1: {}\n');
// The hunk headers `git diff -U0` prints for LOCK → ADDED.
const ADDED_DIFF = '@@ -15,0 +16,3 @@\n@@ -24,0 +28,3 @@\n@@ -29,0 +36,2 @@\n';
const manifest = (
  deps: Record<string, string>,
  exports: Record<string, string> = { '.': './src/index.ts' },
) => JSON.stringify({ name: '@go-ship/x', exports, dependencies: deps });

describe('manifestChange', () => {
  it('tells a dependency change from a waitlist-only exports change', () => {
    const before = manifest({ zod: '^4' });
    expect(manifestChange(before, manifest({ zod: '^4', clsx: '^2' })).dependencies).toBe(true);
    const wl = manifestChange(
      before,
      manifest({ zod: '^4' }, { '.': './src/index.ts', './waitlist': './src/waitlist/index.ts' }),
    );
    expect(wl).toEqual({ waitlistExportsOnly: true, dependencies: false });
    const other = manifestChange(before, manifest({ zod: '^4' }, { '.': './src/main.ts' }));
    expect(other.waitlistExportsOnly).toBe(false);
  });
});

describe('lockfileChange', () => {
  it('attributes an added dependency to its importer', () => {
    expect(lockfileChange(LOCK, ADDED, ADDED_DIFF)).toEqual({
      importers: ['apps/marketing'],
      unscoped: null,
    });
  });

  it('needs the full CI when an existing resolution changes (it may be shared)', () => {
    const bumped = LOCK.replace('integrity: sha512-a', 'integrity: sha512-b');
    expect(lockfileChange(LOCK, bumped, '@@ -26 +26 @@\n').unscoped).toMatch(
      /existing resolved package/,
    );
  });

  it('needs the full CI when the root importer changes', () => {
    const root = LOCK.replace('specifier: ^5.0.5', 'specifier: ^5.1.0');
    expect(lockfileChange(LOCK, root, '@@ -8 +8 @@\n').unscoped).toMatch(/root importer/);
  });
});

describe('lockfile in a change set', () => {
  const pkg = 'apps/marketing/package.json';
  const manifests = { [pkg]: { before: manifest({}), after: manifest({ clsx: '^2' }) } };
  const lockfile = { before: LOCK, after: ADDED, diff: ADDED_DIFF };

  it('is scoped to the package whose manifest added the dependency', () => {
    const p = planOf(changeOf([pkg, 'pnpm-lock.yaml'], { manifests, lockfile }));
    expect(p.full).toBe(false);
    expect(p.scopes).toEqual(['marketing', 'marketing']);
  });

  it('needs the full CI when an importer changed without its package.json', () => {
    const p = planOf(changeOf(['pnpm-lock.yaml'], { lockfile }));
    expect(p.full).toBe(true);
    expect(p.fullWhy.join(' ')).toMatch(/apps\/marketing changed without its package.json/);
  });
});
