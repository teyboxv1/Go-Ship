import { ESLint } from 'eslint';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

/*
 * Proves the apps/api import boundaries (eslint.config.mjs, api plan §4) actually fire, and that
 * no shared package depends on NestJS or Fastify (ADR-005: packages stay framework-independent).
 */
const root = fileURLToPath(new URL('../../../', import.meta.url));
const eslint = new ESLint({ cwd: root });

async function restrictedErrors(importPath: string, file: string): Promise<number> {
  const [result] = await eslint.lintText(`import x from '${importPath}';\nexport default x;\n`, {
    filePath: `${root}${file}`,
  });
  return (result?.messages ?? []).filter((m) => m.ruleId === 'no-restricted-imports').length;
}

const API_FILES = [
  'apps/api/src/common/http/fixture.ts',
  'apps/api/src/config/fixture.ts',
  'apps/api/src/modules/health/fixture.ts',
  'apps/api/src/profiles/public.module.ts',
  'apps/api/src/main.ts',
];
const PACKAGE_FILES = [
  'packages/schemas/src/fixture.ts',
  'packages/core/src/fixture.ts',
  'packages/core/src/waitlist/fixture.ts',
  'packages/services/src/fixture.ts',
  'packages/db/src/fixture.ts',
  'packages/ai/src/fixture.ts',
  'packages/content/src/fixture.ts',
  'packages/ingest/src/fixture.ts',
];

describe('apps/api import boundary', () => {
  beforeAll(async () => {
    await restrictedErrors('zod', API_FILES[0] ?? '');
  });

  it.each([
    '@go-ship/services',
    '@go-ship/services/waitlist',
    '@go-ship/db',
    '@go-ship/db/waitlist',
    '@go-ship/ai',
    '@go-ship/core',
    '@go-ship/content',
    '@go-ship/ingest',
    '@anthropic-ai/sdk',
    'node:sqlite',
    '../../../web/src/server/http',
  ])('rejects %s in shared API code', async (path) => {
    for (const file of API_FILES)
      expect(await restrictedErrors(path, file), file).toBeGreaterThan(0);
  });

  it.each(['@go-ship/schemas', '@nestjs/common', 'fastify', 'zod', 'node:crypto'])(
    'allows %s',
    async (path) => {
      expect(await restrictedErrors(path, API_FILES[0] ?? '')).toBe(0);
    },
  );
});

describe('packages stay framework-independent', () => {
  it.each(['@nestjs/common', '@nestjs/core', 'fastify', '@fastify/cors', 'reflect-metadata'])(
    'rejects %s in every package',
    async (path) => {
      for (const file of PACKAGE_FILES)
        expect(await restrictedErrors(path, file), file).toBeGreaterThan(0);
    },
  );

  it('no package source or manifest references NestJS, Fastify or reflect-metadata', () => {
    const framework = /['"](@nestjs\/[^'"]*|fastify|@fastify\/[^'"]*|reflect-metadata)['"]/;
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        if (name === 'node_modules') continue;
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (
          /\.(ts|tsx|mts|js|mjs|json)$/.test(name) &&
          framework.test(readFileSync(full, 'utf8'))
        ) {
          offenders.push(full);
        }
      }
    };
    walk(join(root, 'packages'));
    expect(offenders).toEqual([]);
  });
});
