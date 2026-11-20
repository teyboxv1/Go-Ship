import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { collectRuntime } from './runtime-files';

describe('runtime templates are packed (run `npx tsx scripts/runtime/sync.ts` after edits)', () => {
  for (const stack of ['typescript', 'laravel'])
    it(`${stack}.json matches the runtime files`, () => {
      const dir = join(import.meta.dirname, 'runtime');
      const packed = JSON.parse(readFileSync(join(dir, `${stack}.json`), 'utf8'));
      expect(packed).toEqual(collectRuntime(join(dir, stack)));
    });
});
