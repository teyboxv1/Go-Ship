import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/** Files generated per app (the runtime folder only holds placeholders for type-checking). */
export const GENERATED_PER_APP = [
  'server/contract.json',
  'server/rules/index.ts',
  'server/db/schema.ts',
  'app/GoShip/contract.json',
  'app/GoShip/Rules/Registry.php',
];

/**
 * The runtime template files of a stack, as `{ path, content }` — what Go Ship copies into every
 * generated app. Used by the sync script (writes `runtime/<stack>.json`) and the drift test.
 */
export function collectRuntime(dir: string): { path: string; content: string }[] {
  const out: { path: string; content: string }[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d).sort()) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else {
        const path = relative(dir, full).split(sep).join('/');
        if (!GENERATED_PER_APP.includes(path))
          out.push({ path, content: readFileSync(full, 'utf8').replace(/\r\n/g, '\n') });
      }
    }
  };
  walk(dir);
  return out;
}
