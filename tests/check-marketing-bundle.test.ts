import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain .mjs script without type declarations
import { findForbidden } from '../scripts/check-marketing-bundle.mjs';

const dirs: string[] = [];
function buildDir(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'gs-bundle-'));
  dirs.push(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

describe('check-marketing-bundle', () => {
  it('passes a clean build', () => {
    expect(findForbidden(buildDir({ 'static/chunks/a.js': 'console.log(1)' }))).toEqual([]);
  });

  it('flags product code planted in a server or static chunk', () => {
    const dir = buildDir({
      'server/app/page.js': 'require("node:sqlite")',
      'static/chunks/b.js': 'import "@anthropic-ai/sdk"',
    });
    expect(findForbidden(dir)).toHaveLength(2);
  });

  it('ignores the build cache and trace files', () => {
    const dir = buildDir({
      'cache/x.json': 'GO_SHIP_DB_PATH',
      'server/a.js.nft.json': 'node:sqlite',
    });
    expect(findForbidden(dir)).toEqual([]);
  });
});
