import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain .mjs script without type declarations
import { findForbidden } from '../../../scripts/check-api-bundle.mjs';

const dirs: string[] = [];
const meta = (inputs: string[], imports: string[]) =>
  JSON.stringify({
    inputs: Object.fromEntries(inputs.map((input) => [input, {}])),
    outputs: {
      'dist/public.js': {
        imports: imports.map((path) => ({ path, kind: 'import-statement', external: true })),
      },
    },
  });

function dist(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'gs-api-bundle-'));
  dirs.push(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const CLEAN_META = meta(
  ['src/main.ts', '../../packages/schemas/src/index.ts'],
  ['@nestjs/core', 'node:crypto', 'zod'],
);

describe('check-api-bundle', () => {
  it('passes a clean bundle', () => {
    expect(
      findForbidden(dist({ 'public.js': 'console.log(1)', 'public.meta.json': CLEAN_META })),
    ).toEqual([]);
  });

  it.each([
    'import "node:sqlite"',
    'new DatabaseSync(p)',
    'import "@anthropic-ai/sdk"',
    'process.env.GO_SHIP_DB_PATH',
  ])('fails on planted %s', (planted) => {
    const problems = findForbidden(dist({ 'public.js': planted, 'public.meta.json': CLEAN_META }));
    expect(problems.length).toBeGreaterThan(0);
  });

  it.each([
    '../../packages/services/src/project.service.ts',
    '../../packages/db/src/connection.ts',
    '../../packages/core/src/backend/compile.ts',
    '../../packages/ai/src/anthropic-client.ts',
    '../../packages/content/src/index.ts',
    '../../packages/ingest/src/index.ts',
  ])('fails when product package input %s is bundled', (input) => {
    const problems = findForbidden(
      dist({ 'public.js': '', 'public.meta.json': meta([input], []) }),
    );
    expect(problems).toEqual([`public.meta.json: bundles ${input}`]);
  });

  it('allows the waitlist subfolders that M5 will bundle', () => {
    const inputs = [
      '../../packages/core/src/waitlist/policy.ts',
      '../../packages/db/src/waitlist/repo.ts',
    ];
    expect(findForbidden(dist({ 'public.js': '', 'public.meta.json': meta(inputs, []) }))).toEqual(
      [],
    );
  });

  it.each(['better-sqlite3', 'pg', '@go-ship/services', 'openai'])(
    'fails on the external import %s',
    (path) => {
      const problems = findForbidden(
        dist({ 'public.js': '', 'public.meta.json': meta([], [path]) }),
      );
      expect(problems).toEqual([
        `public.meta.json: imports ${path} at runtime (not on the allow-list)`,
      ]);
    },
  );

  it('fails when the metafile is missing', () => {
    expect(findForbidden(dist({ 'public.js': '' }))).toHaveLength(1);
  });
});
