import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { workshop } from '../test-fixtures-effects';
import { typedSample } from '../test-fixtures-typed';
import { heldOperations, withoutHeld } from '../validate/holds';
import { freshDb, sqlOf, testEngine } from './test-db';
import { failures, SEED } from './test-owner-db';

/*
 * R-B (docs/audits/2026-12-r-b-workshop-design.md): the approved access matrix on the generated
 * workshop migration, the same checks on main's own migration (the "before" side), and the five
 * planned mutants, each of which must be caught by a named check.
 */

const c = compileSample(typedSample(workshop));
const MIGRATION = sqlOf(withoutHeld(c)).migration;
const MAIN = readFileSync(
  join(__dirname, '..', '__fixtures__', 'r-b-main', 'workshop-typed.r1.sql'),
  'utf8',
);

async function run(migration: string, extra = ''): Promise<string[]> {
  const db = await freshDb();
  await db.exec(migration);
  await db.exec(SEED);
  if (extra) await db.exec(extra);
  const out = await failures(db);
  await db.close();
  return out;
}

/** The migration with one helper's definition replaced (the body between `as $$` and `$$;`). */
function helperBody(migration: string, fn: string, body: string): string {
  const start = migration.indexOf(`create or replace function goship_private."${fn}"`);
  expect(start).toBeGreaterThan(-1);
  const open = migration.indexOf('as $$', start) + 'as $$'.length;
  const close = migration.indexOf('$$;', open);
  return migration.slice(0, open) + `\n  ${body}\n` + migration.slice(close);
}

describe(`R-B workshop ownership helpers (${testEngine()})`, () => {
  it('only submitReview and takeSeat are held, as before', () => {
    expect([...heldOperations(c)].sort()).toEqual(['submitReview', 'takeSeat']);
  });

  it('after: the generated migration meets the whole access matrix', async () => {
    expect(await run(MIGRATION)).toEqual([]);
  }, 240_000);

  it("before: main's migration refuses both owners (and nothing else differs)", async () => {
    expect(await run(MAIN)).toEqual([
      'read:tasks:owner',
      'read:tasks:other',
      'read:reviews:owner',
      'read:reviews:other',
      'read:invoices:owner',
      'read:invoices:other',
      'read:invoice_lines:owner',
      'read:invoice_lines:other',
      'write:owner-create',
      'write:owner-frob',
      'write:owner-delete',
      'call:owner-project',
      'call:other-project',
      'call:missing-project',
      'call:owner-task',
      'call:other-task',
      'call:owner-invoice',
      'call:other-invoice',
      'catalog:helpers',
    ]);
  }, 240_000);

  it('mutant 1: a helper that ignores auth.uid() is caught', async () => {
    const m = helperBody(
      MIGRATION,
      'owns_project',
      'select exists (select 1 from public."projects" x where x.id = $1)',
    );
    const got = await run(m);
    expect(got).toContain('read:tasks:other');
    expect(got).toContain('call:other-project');
  }, 240_000);

  it('mutant 2: a helper taking a user parameter is caught', async () => {
    const extra = `create or replace function goship_private.owns_project(id uuid, who uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public."projects" x where x.id = $1 and x."member_id" = $2)
$$;
grant execute on function goship_private.owns_project(uuid, uuid) to authenticated;`;
    const got = await run(MIGRATION, extra);
    expect(got).toContain('catalog:helpers');
  }, 240_000);

  it('mutant 3: helpers in public (callable through the API) are caught', async () => {
    const m = MIGRATION.split('goship_private')
      .join('public')
      .replace(/^create schema if not exists public;$/m, '');
    const got = await run(m);
    expect(got).toContain('catalog:exposed');
    expect(got).toContain('catalog:helpers');
  }, 240_000);

  it('mutant 4: an owner SELECT policy on projects (B2) is caught', async () => {
    const extra = `create policy zz_b2 on public.projects for select to authenticated using (member_id = auth.uid());`;
    const got = await run(MIGRATION, extra);
    expect(got).toEqual(['read:projects:owner', 'read:projects:other']);
  }, 240_000);

  it('mutant 5: owns_task skipping the project hop is caught', async () => {
    const m = helperBody(
      MIGRATION,
      'owns_task',
      'select exists (select 1 from public."tasks" x where x.id = $1)',
    );
    const got = await run(m);
    expect(got).toContain('read:reviews:other');
    expect(got).toContain('call:other-task');
  }, 240_000);
});
