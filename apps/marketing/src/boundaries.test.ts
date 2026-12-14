import { ESLint } from 'eslint';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

/*
 * Proves the marketing import boundary (eslint.config.mjs) actually fires: product code, the AI
 * SDK, SQLite and server code must never reach the public site or its browser bundle.
 */
const root = fileURLToPath(new URL('../../../', import.meta.url));
const eslint = new ESLint({ cwd: root });

async function restrictedErrors(importPath: string, file: string): Promise<number> {
  const [result] = await eslint.lintText(`import x from '${importPath}';\nexport default x;\n`, {
    filePath: `${root}apps/marketing/src/${file}`,
  });
  return (result?.messages ?? []).filter((m) => m.ruleId === 'no-restricted-imports').length;
}

const component = 'components/landing/fixture.tsx';
const routeHandler = 'app/api/fixture/route.ts';

describe('marketing import boundary', () => {
  // ESLint loads the flat config and the TypeScript parser on first use. Do that once here, so
  // each test below measures only its own lint call (vitest gives hooks a longer time budget).
  beforeAll(async () => {
    await restrictedErrors('react', component);
    await restrictedErrors('react', routeHandler);
  });

  it.each([
    '@go-ship/services',
    '@go-ship/services/anything-else',
    '@go-ship/db',
    '@go-ship/db/waitlist',
    '@go-ship/ai',
    '@go-ship/core',
    '@go-ship/content',
    '@go-ship/ingest',
    '@anthropic-ai/sdk',
    'node:sqlite',
    '../../../../web/src/server/services',
  ])('rejects %s everywhere in the app', async (path) => {
    expect(await restrictedErrors(path, component)).toBeGreaterThan(0);
    expect(await restrictedErrors(path, routeHandler)).toBeGreaterThan(0);
  });

  it.each(['@/server/env', 'server-only'])('rejects %s from browser-bound code', async (path) => {
    expect(await restrictedErrors(path, component)).toBeGreaterThan(0);
    expect(await restrictedErrors(path, 'lib/fixture.ts')).toBeGreaterThan(0);
    expect(await restrictedErrors(path, 'app/fixture/page.tsx')).toBeGreaterThan(0);
    expect(await restrictedErrors(path, 'app/not-found.tsx')).toBeGreaterThan(0);
  });

  it('lets route handlers use server code', async () => {
    expect(await restrictedErrors('@/server/env', routeHandler)).toBe(0);
  });

  it.each(['@go-ship/schemas', 'react', '@/components/ui/button'])('allows %s', async (path) => {
    expect(await restrictedErrors(path, component)).toBe(0);
  });
});
