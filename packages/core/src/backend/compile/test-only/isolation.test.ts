import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { backendContent } from '@go-ship/content';
import { emitterFor } from '../../stacks';
import { compileSample } from '../../test-compile';
import { SAMPLES } from '../../test-fixtures';
import { reviewTestOnly } from '../../test-fixtures-preconditions';
import { typedSample } from '../../test-fixtures-typed';
import { review } from '../../test-fixtures-unfamiliar';
import { withoutHeld } from '../../validate/holds';

/** An import of the test-only release or of its fixture. */
const TEST_ONLY_IMPORTS = /from\s+['"][^'"]*(test-only\/|test-fixtures-preconditions)[^'"]*['"]/;

/*
 * C3-C2 §8.3: the test-only release can never reach a shipped pack. (1) Only tests, test fixtures
 * and the CI sample scripts import it (an automated import-boundary scan of the whole repository);
 * (2) every shipped pack (every sample, every stack, review included) carries no TEST-ONLY grant,
 * no precondition artifact of a held operation and no review function, route or rule file, while
 * the test-only compile does.
 */

const ROOT = join(__dirname, '../../../../../..');
const SCANNED = ['packages', 'apps', 'scripts'];
const SKIP = new Set(['node_modules', 'dist', '.next', '.turbo', 'runtime']);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    if (SKIP.has(d.name) || d.name.startsWith('.')) return [];
    const p = join(dir, d.name);
    return d.isDirectory() ? sources(p) : /\.(ts|tsx|mts)$/.test(d.name) ? [p] : [];
  });
}

const allowed = (path: string) =>
  /\.test\.ts$/.test(path) ||
  /(^|\/)test-fixtures[\w-]*\.ts$/.test(path) ||
  /compile\/(preconditions\/(test|race|matrix)-world|test-only\/[\w-]+)\.ts$/.test(path) ||
  path.startsWith('scripts/backend-samples/');

describe('C3-C2 test-only compile isolation', () => {
  it('only tests, test fixtures and the CI sample scripts import the test-only release', () => {
    const offenders = SCANNED.flatMap((d) => sources(join(ROOT, d)))
      .map((f) => relative(ROOT, f).split(sep).join('/'))
      .filter((f) => !allowed(f))
      .filter((f) => TEST_ONLY_IMPORTS.test(readFileSync(join(ROOT, f), 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('the package entry points export nothing test-only', () => {
    for (const f of ['packages/core/src/index.ts', 'packages/core/src/backend/index.ts'])
      expect(readFileSync(join(ROOT, f), 'utf8')).not.toMatch(TEST_ONLY_IMPORTS);
  });

  for (const target of ['supabase', 'typescript', 'laravel'] as const)
    it(`${target}: no shipped pack carries a test-only grant or a held operation's precondition`, () => {
      for (const s of [...SAMPLES, review, typedSample(review)]) {
        const c = compileSample(s, target);
        const text = emitterFor(target)!
          .files(withoutHeld(c), 1, backendContent.runtime)
          .map((f) => `${f.path}\n${f.content}`)
          .join('\n');
        expect(text).not.toMatch(/TEST-ONLY|goship_pre_/);
        if (s.name === review.name) {
          expect(text).not.toMatch(/decide_manuscript|submit_review|decideManuscript|submitReview/);
          expect(text).not.toMatch(/"preconditions"/);
        }
      }
      const test = emitterFor(target)!
        .files(reviewTestOnly(target), 1, backendContent.runtime)
        .map((f) => f.content)
        .join('\n');
      expect(test).toMatch(/TEST-ONLY|"preconditions"|goship_pre_/);
    });
});
