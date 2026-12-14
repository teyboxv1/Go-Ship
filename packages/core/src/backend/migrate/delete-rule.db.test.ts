import { afterEach, describe, expect, it } from 'vitest';
import { freshDb, testEngine, type Db } from '../compile/test-db';
import { columnChange } from './column-diff';
import { deleteRuleStep } from './delete-rule';

/*
 * V1: a link's delete rule can change between revisions (a re-drafted contract turned
 * bookings.borrower_id from restrict into cascade). The migration keeps every row, enforces the
 * new rule, and its rollback restores the old one. A new link target is still blocked.
 */

const RESTRICT = `uuid not null references public."members"(id) on delete restrict`;
const CASCADE = `uuid not null references public."members"(id) on delete cascade`;
const col = (def: string) => ({
  table: 'bookings',
  column: 'borrower_id',
  type: 'uuid',
  notNull: true,
  def,
});

let db: Db | null = null;
afterEach(async () => {
  await db?.close();
  db = null;
});

async function seeded(): Promise<Db> {
  const d = await freshDb();
  await d.exec(`
    create table public.members (id uuid primary key);
    create table public.bookings (id uuid primary key, borrower_id ${RESTRICT});
    insert into public.members values ('00000000-0000-0000-0000-000000000001');
    insert into public.bookings values ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000001');
  `);
  return d;
}

const deleteMember = (d: Db) =>
  d
    .query(`delete from public.members where id = '00000000-0000-0000-0000-000000000001'`)
    .then(() => true)
    .catch(() => false);
const bookings = async (d: Db) =>
  (await d.query<{ n: number }>('select count(*)::int as n from public.bookings')).rows[0]!.n;

describe(`V1: a link's delete rule changes between revisions (${testEngine()})`, () => {
  it('is a migration step, not a block, and a new target stays blocked', () => {
    const diff = columnChange('bookings', col(RESTRICT), col(CASCADE));
    expect(diff.blocked).toEqual([]);
    expect(diff.steps.map((s) => s.kind)).toEqual(['set-delete-rule']);
    const moved = columnChange(
      'bookings',
      col(RESTRICT),
      col(`uuid not null references public."people"(id) on delete restrict`),
    );
    expect(moved.blocked[0]).toMatch(/link target changes/);
  });

  it(
    'keeps every row, enforces the new rule, and rolls back to the old one',
    { timeout: 30_000 },
    async () => {
      const step = deleteRuleStep('bookings', 'borrower_id', RESTRICT, CASCADE)!;
      db = await seeded();
      await db.exec(step.sql);
      expect(await bookings(db)).toBe(1);
      await db.exec('begin');
      expect(await deleteMember(db)).toBe(true);
      expect(await bookings(db)).toBe(0);
      await db.exec('rollback');
      await db.exec(step.rollback!);
      expect(await deleteMember(db)).toBe(false);
      expect(await bookings(db)).toBe(1);
    },
  );
});
