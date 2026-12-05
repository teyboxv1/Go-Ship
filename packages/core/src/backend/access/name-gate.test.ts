import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * C0 acceptance, "no name-derived access" (CI grep gate): no authorization code reads a role's
 * `auth` label or a staff / admin / guest name list. The contract-level `c.auth.guestAllowed`
 * (the user's guest-checkout answer) is not a role read and is allowed.
 */

const backend = join(__dirname, '..');
const runtime = join(backend, '../../../content/src/backend/runtime');
const tsFiles = (dir: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    .map((f) => join(dir, f));

const FILES = [
  join(backend, 'policies.ts'),
  ...tsFiles(join(backend, 'access')),
  ...tsFiles(join(backend, 'compile')).filter((f) => !/test-(db|shims)\.ts$/.test(f)),
  join(backend, 'validate/access.ts'),
  join(backend, 'validate/containment.ts'),
  join(backend, 'stacks/typescript/runtime-contract.ts'),
  join(runtime, 'typescript/server/runtime/policy.ts'),
  join(runtime, 'typescript/server/runtime/visible.ts'),
  join(runtime, 'laravel/app/GoShip/Access.php'),
  join(runtime, 'laravel/app/GoShip/Visible.php'),
];

const FORBIDDEN = [
  /(?<!\bc)\.auth\b(?!\.guestAllowed)/, // a role's auth label (r.auth, role.auth, ->auth)
  /->auth\b|\['auth'\]/,
  /\b(ADMIN|STAFF|GUEST)\b/,
  /\/[^/\n]*\b(staff|admin|guest|visitor|owner)\b[^/\n]*\/i/i, // a role-name regex
  /isStaff/,
];

describe('C0 grep gate: no access from role names', () => {
  it.each(FILES.map((f) => [f.slice(backend.length - 'backend'.length)]))('%s', (rel) => {
    const file = FILES.find((f) => f.endsWith(rel.slice('backend'.length)))!;
    const lines = readFileSync(file, 'utf8').split('\n');
    const hits = lines
      .map((l, i) => ({ l, n: i + 1 }))
      .filter(({ l }) => !/^\s*(\/\/|\*|\/\*|#)/.test(l))
      .filter(({ l }) => FORBIDDEN.some((re) => re.test(l)));
    expect(hits).toEqual([]);
  });
});
