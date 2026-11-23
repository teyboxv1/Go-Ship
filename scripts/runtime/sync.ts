/**
 * Packs the runtime templates of each stack into content data, so Go Ship can copy them into
 * generated apps without reading files at run time. Run after editing a runtime file:
 *   npx tsx scripts/runtime/sync.ts
 * (A test fails when the packed copy is out of date.)
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectRuntime } from '../../packages/content/src/backend/runtime-files';

const base = join(
  import.meta.dirname,
  '..',
  '..',
  'packages',
  'content',
  'src',
  'backend',
  'runtime',
);
for (const stack of ['typescript', 'laravel']) {
  const files = collectRuntime(join(base, stack));
  writeFileSync(join(base, `${stack}.json`), `${JSON.stringify(files, null, 2)}\n`);
  console.log(`${stack}: ${files.length} files`);
}
