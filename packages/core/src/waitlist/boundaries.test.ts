import { ESLint } from 'eslint';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

/*
 * @go-ship/core/waitlist must stay pure and self-contained: its only dependency outside its own
 * folder is @go-ship/schemas, which depends only on zod. Two checks: the lint rule fires on
 * forbidden imports, and the real source files import nothing else (the whole graph).
 */
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const here = fileURLToPath(new URL('./', import.meta.url));
const schemasDir = `${root}packages/schemas/src/`;
const eslint = new ESLint({ cwd: root });

async function restrictedErrors(
  importPath: string,
  file = 'packages/core/src/waitlist/fixture.ts',
) {
  const [result] = await eslint.lintText(`import x from '${importPath}';\nexport default x;\n`, {
    filePath: `${root}${file}`,
  });
  return (result?.messages ?? []).filter((m) => m.ruleId === 'no-restricted-imports').length;
}

const IMPORT = /^\s*(?:import|export)\b[^'"]*?from\s*['"]([^'"]+)['"]/gm;
const importsOf = (file: string) =>
  [...readFileSync(file, 'utf8').matchAll(IMPORT)].map((m) => m[1] ?? '');
const sources = (dir: string) =>
  readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));

describe('core/waitlist import boundary (lint)', () => {
  // ESLint loads the flat config and parser on first use; do it once outside the timed tests.
  beforeAll(async () => {
    await restrictedErrors('./policy');
  });

  it.each([
    '../shared/result',
    '../backend',
    '../../index',
    '@go-ship/core',
    '@go-ship/core/waitlist',
    '@go-ship/services',
    '@go-ship/services/waitlist',
    '@go-ship/db',
    '@go-ship/db/waitlist',
    '@go-ship/ai',
    '@go-ship/content',
    '@go-ship/ingest',
    '@anthropic-ai/sdk',
    'node:sqlite',
    'node:crypto',
    'node:fs',
  ])('rejects %s', async (path) => {
    expect(await restrictedErrors(path)).toBeGreaterThan(0);
  });

  it.each(['./policy', './tokens', '@go-ship/schemas'])('allows %s', async (path) => {
    expect(await restrictedErrors(path)).toBe(0);
  });

  it('leaves the rest of core under its existing rules', async () => {
    expect(await restrictedErrors('../shared/result', 'packages/core/src/backend/fixture.ts')).toBe(
      0,
    );
    expect(
      await restrictedErrors('node:fs', 'packages/core/src/backend/fixture.ts'),
    ).toBeGreaterThan(0);
  });
});

describe('core/waitlist dependency graph (source files)', () => {
  it('imports only its own files and @go-ship/schemas', () => {
    const files = sources(here);
    expect(files.length).toBeGreaterThanOrEqual(8);
    for (const f of files) {
      for (const spec of importsOf(`${here}${f}`)) {
        const ok = spec === '@go-ship/schemas' || (spec.startsWith('./') && !spec.includes('..'));
        expect(ok, `${f} imports ${spec}`).toBe(true);
      }
    }
  });

  it('@go-ship/schemas, its one external dependency, imports only zod and itself', () => {
    for (const f of sources(schemasDir)) {
      for (const spec of importsOf(`${schemasDir}${f}`)) {
        expect(spec === 'zod' || spec.startsWith('./'), `schemas/${f} imports ${spec}`).toBe(true);
      }
    }
  });

  it('is reachable only through its own subpath, not the main core entry', () => {
    const pkg = JSON.parse(readFileSync(`${root}packages/core/package.json`, 'utf8')) as {
      exports: Record<string, string>;
    };
    expect(pkg.exports).toEqual({ '.': './src/index.ts', './waitlist': './src/waitlist/index.ts' });
    expect(readFileSync(`${root}packages/core/src/index.ts`, 'utf8')).not.toMatch(/waitlist/);
  });

  it('uses no clock, randomness or global I/O', () => {
    for (const f of sources(here)) {
      const code = readFileSync(`${here}${f}`, 'utf8');
      expect(code, f).not.toMatch(
        /Date\.now\(|new Date\(\)|Math\.random|crypto\.|fetch\(|process\./,
      );
    }
  });
});
