import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { collectRuntime } from './runtime-files';

describe('runtime templates are packed', () => {
  it('typescript.json matches the runtime files (run `npx tsx scripts/runtime/sync.ts` after edits)', () => {
    const dir = join(import.meta.dirname, 'runtime');
    const packed = JSON.parse(readFileSync(join(dir, 'typescript.json'), 'utf8'));
    expect(packed).toEqual(collectRuntime(join(dir, 'typescript')));
  });
});
