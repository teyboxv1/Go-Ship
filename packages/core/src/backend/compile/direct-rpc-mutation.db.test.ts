import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { workshop } from '../test-fixtures-effects';
import { typedSample } from '../test-fixtures-typed';
import { withoutHeld } from '../validate/holds';
import { compileSecurityTap } from './pgtap-security';
import { freshDb, sqlOf, tap, testEngine } from './test-db';

/*
 * Remediation R-C mutation: the corrected direct-rpc case must catch a rename_task that no longer
 * checks who owns the task. The mutant drops the ownership predicate from the function only (its
 * UPDATE … WHERE and its re-check); the table's policies stay, so only this case can notice.
 */

const CASE = '[P-Task.update.Member.own/direct-rpc]';
const OWNER =
  '((exists (select 1 from public."projects" p1 where p1.id = "tasks"."project_id" and p1."member_id" = auth.uid())))';

/** The migration with rename_task's ownership checks replaced by `true`. */
function withoutOwnerCheck(migration: string): string {
  const start = migration.indexOf('create or replace function public."rename_task"');
  const end = migration.indexOf('end $$;', start);
  const body = migration.slice(start, end);
  const mutated = body.split(OWNER).join('(true)');
  expect(body.split(OWNER)).toHaveLength(3); // the UPDATE … WHERE and the re-check
  return migration.slice(0, start) + mutated + migration.slice(end);
}

async function resultOf(migration: string): Promise<string> {
  const c = compileSample(typedSample(workshop));
  const db = await freshDb();
  await db.exec(migration);
  const sql = compileSecurityTap(c).sql.replace('create extension if not exists pgtap;', '');
  const line = (await tap(db, sql)).find((l) => l.includes(CASE));
  await db.close();
  return line ?? 'missing';
}

describe(`R-C direct-rpc ownership mutation (${testEngine()})`, () => {
  const migration = sqlOf(withoutHeld(compileSample(typedSample(workshop)))).migration;

  it('the shipped rename_task refuses a non-owner: the case passes', async () => {
    expect(await resultOf(migration)).toMatch(/^ok\b/);
  }, 120_000);

  it('a rename_task without its ownership check is caught by the case', async () => {
    expect(await resultOf(withoutOwnerCheck(migration))).toMatch(/^not ok\b/);
  }, 120_000);
});
