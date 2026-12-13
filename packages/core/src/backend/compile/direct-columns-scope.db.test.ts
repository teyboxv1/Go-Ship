import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { withConfirmedGrants, type GrantFixture } from '../test-fixtures-grants';
import {
  padBoth,
  padChanged,
  padOwn,
  padOwnBoth,
  padRevoked,
  padStatus,
} from '../test-fixtures-scope';
import { operationBlocks, withoutHeld } from '../validate/holds';
import { asUser, freshDb, sqlOf, testEngine, uid, type Db } from './test-db';
import { columnRights } from './test-direct-db';

/*
 * R-D row scope × field scope on a real database (PGlite locally, Postgres 16 in CI): ONE role,
 * Editor, edits the title of its own cards (editMyCard) and the priority of every card
 * (moderateCard), writes notes with text on its own cards (noteMyCard) and flags on any card
 * (flagCard). Both are the one database role `authenticated`, and permissive row policies are
 * OR'd per command, not per column: a pooled column grant under "own OR all" would let an editor
 * retitle someone else's card. The generator must never emit that; what it cannot keep apart is
 * held. Every probe runs as editor A against editor B's card (KB) and A's own (KA).
 */

type C = BackendContractContent;
type R = Awaited<ReturnType<typeof asUser>>;
const [A, B, KA, KB] = [uid(1), uid(2), uid(60), uid(61)];
const rows = (r: R) => ('error' in r ? r.error : `rows:${Math.max(r.count, r.rows.length)}`);
const set = (k: string, cols: string) =>
  `update public.cards set ${cols} where id = '${k}' returning id`;
const note = (k: string, cols: string, vals: string) =>
  `insert into public.notes (card_id, ${cols}) values ('${k}', ${vals}) returning id`;
const PROBES = {
  ownTitle: set(KA, `title = 'new'`),
  otherPriority: set(KB, `priority = 'high'`),
  otherTitle: set(KB, `title = 'new'`),
  otherBoth: set(KB, `title = 'new', priority = 'high'`),
  ownText: note(KA, 'text', `'t'`),
  otherText: note(KB, 'text', `'t'`),
  otherFlag: note(KB, 'flag', `'f'`),
  otherBothNote: note(KB, 'text, flag', `'t', 'f'`),
};
// The writes that must never succeed, in any state: a field on rows its operation does not reach.
const NEVER = ['otherTitle', 'otherBoth', 'otherText', 'otherBothNote'];

const confirmed = (fx: GrantFixture) => withConfirmedGrants(fx, compileSample(fx.sample));
const holds = (c: C) =>
  operationBlocks(c)
    .map((f) => `${f.subject}:${f.code}`)
    .sort();

async function deployed(c: C, extra = '', field = 'priority'): Promise<Db> {
  const db = await freshDb();
  await db.exec(sqlOf(withoutHeld(c)).migration);
  await db.exec(`insert into auth.users (id) values ('${A}'), ('${B}');
    insert into public.user_roles values ('${A}', 'Editor'), ('${B}', 'Editor');
    insert into public.cards (id, editor_id, title, ${field}) values
      ('${KA}', '${A}', 'a', 'low'), ('${KB}', '${B}', 'b', 'low');
    ${extra}`);
  return db;
}

async function matrix(db: Db): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [name, sql] of Object.entries(PROBES)) out[name] = rows(await asUser(db, A, sql));
  return out;
}
const refused = (v: string) => !v.startsWith('rows:') || v === 'rows:0';

const RLS = (t: string) => `new row violates row-level security policy for table "${t}"`;
const DENIED = (t: string) => `permission denied for table ${t}`;
// The own-and-every-row grants disagree on fields: C2 holds both card operations (the rows are
// other users'), so nothing on cards is writable; notes stay under the C0 default (own cards).
const HELD_CARDS = {
  ownTitle: DENIED('cards'),
  otherPriority: DENIED('cards'),
  otherTitle: DENIED('cards'),
  otherBoth: DENIED('cards'),
  ownText: 'rows:1',
  otherText: RLS('notes'),
  otherFlag: RLS('notes'),
  otherBothNote: RLS('notes'),
};
// Only the own-rows grants are in force: editMyCard live (title, own rows), moderateCard and
// noteMyCard held, flagCard under the C0 default (own cards).
const OWN_ONLY = {
  ownTitle: 'rows:1',
  otherPriority: DENIED('cards'),
  otherTitle: 'rows:0',
  otherBoth: DENIED('cards'),
  ownText: DENIED('notes'),
  otherText: DENIED('notes'),
  otherFlag: RLS('notes'),
  otherBothNote: DENIED('notes'),
};
const CASES: [GrantFixture, string[], Record<string, string>, [string, string[]][]][] = [
  [
    padBoth,
    ['editMyCard:unresolved-permission', 'moderateCard:unresolved-permission'],
    HELD_CARDS,
    [],
  ],
  [
    padChanged,
    ['editMyCard:unresolved-permission', 'moderateCard:unresolved-permission'],
    HELD_CARDS,
    [],
  ],
  [
    padRevoked,
    ['moderateCard:unresolved-permission', 'noteMyCard:grant-fields-unenforced'],
    OWN_ONLY,
    [['cards', ['title']]],
  ],
  [
    padOwn,
    ['moderateCard:unresolved-permission', 'noteMyCard:grant-fields-unenforced'],
    OWN_ONLY,
    [['cards', ['title']]],
  ],
];

describe(`R-D row scope × field scope, one role (${testEngine()})`, () => {
  for (const [fx, held, want, update] of CASES)
    it(`${fx.name}: no field reaches rows its operation does not`, async () => {
      const c = confirmed(fx);
      expect(holds(c)).toEqual(held);
      const db = await deployed(c);
      const m = await matrix(db);
      expect(m).toEqual(want);
      for (const k of NEVER) expect(refused(m[k]!), `${k}=${m[k]}`).toBe(true);
      expect([...(await columnRights(db, 'authenticated', 'UPDATE'))]).toEqual(update);
      await db.close();
    }, 120_000);

  it('mutation: the pooled grant under "own OR all" rows lets an editor retitle others\' cards', async () => {
    const unsafe = `grant update ("title", "priority") on public.cards to authenticated;
      create policy zz_all on public.cards for update to authenticated
        using (public.has_role('Editor')) with check (public.has_role('Editor'));`;
    const db = await deployed(confirmed(padBoth), unsafe);
    const m = await matrix(db);
    expect([m.otherTitle, m.otherBoth, m.otherPriority]).toEqual(['rows:1', 'rows:1', 'rows:1']);
    await db.close();
  }, 120_000);

  it('control: one own-rows grant for both fields keeps both live, on own rows only', async () => {
    const c = confirmed(padOwnBoth);
    expect(holds(c).filter((h) => /^(editMyCard|moderateCard):/.test(h))).toEqual([]);
    const db = await deployed(c);
    const own = rows(await asUser(db, A, set(KA, `title = 'n', priority = 'high'`)));
    expect(own).toBe('rows:1');
    const m = await matrix(db);
    expect([m.otherTitle, m.otherPriority, m.otherBoth]).toEqual(['rows:0', 'rows:0', 'rows:0']);
    await db.close();
  }, 120_000);

  it('the literal `status` field: a direct write to it is refused for every row', async () => {
    const db = await deployed(confirmed(padStatus), '', 'status');
    expect((await columnRights(db, 'authenticated', 'UPDATE')).get('cards') ?? []).not.toContain(
      'status',
    );
    for (const k of [KA, KB])
      expect(refused(rows(await asUser(db, A, set(k, `status = 'x'`)))), k).toBe(true);
    await db.close();
  }, 120_000);
});
