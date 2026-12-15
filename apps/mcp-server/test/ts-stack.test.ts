import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { backendContent } from '@go-ship/content';
import {
  allowsGuestCheckout,
  capabilityProfile,
  compileContract,
  typescriptEmitter,
  validateContract,
} from '@go-ship/core';
import { describe, expect, it } from 'vitest';
import { clinic, type Sample } from '../../../packages/core/src/backend/test-fixtures';

/*
 * The generated TypeScript backend is real code: write it out and run its own Vitest suite (Postgres
 * in memory). Clinic covers lists of your own rows, updates, staff-only moves, child records, input
 * checks and overlaps. CI runs all six samples, also on Postgres 16.
 */

const ROOT = join(import.meta.dirname, '..', '..', '..', '.tmp-ts', 'go-ship-test');

function write(s: Sample, name = s.name) {
  const caps = capabilityProfile(s.blueprint, s.spec, null);
  const contract = validateContract(
    compileContract({
      spec: s.spec,
      caps,
      selection: { target: 'typescript', variant: 'hono', reasons: [], blocked: [] },
      guestAllowed: allowsGuestCheckout(s.blueprint),
      draft: s.draft,
    }),
  );
  const dir = join(ROOT, name);
  rmSync(dir, { recursive: true, force: true });
  for (const f of typescriptEmitter.files(contract, 1, backendContent.runtime)) {
    mkdirSync(dirname(join(dir, f.path)), { recursive: true });
    writeFileSync(join(dir, f.path), f.content);
  }
  return dir;
}

function vitest(dir: string) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith('VITEST')),
  );
  // Run from inside the folder: paths with spaces break `npx` arguments under a shell.
  const r = spawnSync('npx', ['vitest', 'run', '--reporter=verbose'], {
    cwd: dir,
    shell: true,
    encoding: 'utf8',
    env,
    timeout: 180_000,
  });
  // CI forces colours: strip ANSI codes so the output can be matched as plain text.
  const ansi = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
  return { ok: r.status === 0, out: `${r.stdout}\n${r.stderr}`.replace(ansi, '') };
}

describe('generated TypeScript backend', () => {
  it('passes its own test suite (clinic)', () => {
    const r = vitest(write(clinic));
    expect(r.ok, r.out).toBe(true);
    expect(r.out).toMatch(/a user never sees another user's rows/);
    expect(r.out).toMatch(/an overlapping booking is refused \(409\)/);
    expect(r.out).toMatch(/cannot add to another user's record/);
  }, 200_000);

  it('mutation check: when the owner rule and the list scope leak, the suite fails', () => {
    const dir = write(clinic, 'clinic-leaky');
    const file = join(dir, 'server', 'contract.json');
    const c = JSON.parse(readFileSync(file, 'utf8'));
    c.entities.Visit.ownSql = 'true';
    for (const op of c.operations) if (op.query) delete op.query.mine;
    writeFileSync(file, JSON.stringify(c));
    const r = vitest(dir);
    expect(r.ok).toBe(false);
    expect(r.out).toMatch(/× .*a user never sees another user's rows/);
  }, 200_000);
});
