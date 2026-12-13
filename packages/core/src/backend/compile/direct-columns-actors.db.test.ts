import type { BackendContractContent, Grant } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { desk, deskBoth, deskSolo, deskWriters } from '../test-fixtures-desk';
import { withConfirmedGrants, type GrantFixture } from '../test-fixtures-grants';
import { operationBlocks } from '../validate/holds';
import { asUser, freshDb, sqlOf, testEngine, uid, type Db } from './test-db';
import { withoutHeld } from '../validate/holds';
import { columnRights, tableRights } from './test-direct-db';

/*
 * R-D cross-actor authorization on a real database (PGlite locally, Postgres 16 in CI): writers
 * may set a card's title (retitleCard, addCard), taggers its label (labelCard, fileCard), both see
 * every card, and both are the one database role `authenticated`. A column grant pooled from both
 * operations would let a writer change the label (and a tagger the title): the generated
 * migration must never grant that, in any grant state, and the operations it cannot keep apart
 * are held with the reason named, never left live and refused.
 */

type C = BackendContractContent;
type R = Awaited<ReturnType<typeof asUser>>;
const [W, T, NOBODY, B1, K1] = [uid(1), uid(2), uid(3), uid(50), uid(60)];
const rows = (r: R) => ('error' in r ? r.error : `rows:${Math.max(r.count, r.rows.length)}`);
const DENIED = 'permission denied for table cards';
const set = (cols: string) => `update public.cards set ${cols} where id = '${K1}' returning id`;
const add = (cols: string, vals: string) =>
  `insert into public.cards (board_id, ${cols}) values ('${B1}', ${vals}) returning id`;
const PROBES = {
  title: set(`title = 'new'`),
  label: set(`label = 'new'`),
  both: set(`title = 'new', label = 'new'`),
  addTitle: add('title', `'t2'`),
  addLabel: add('label', `'l2'`),
  addBoth: add('title, label', `'t2', 'l2'`),
};

const READ = `create policy zz_read on public.cards for select to authenticated using (true);
  create policy zz_boards on public.boards for select to authenticated using (true);`;
const tagger = (g: Grant) => g.principal.kind === 'role' && g.principal.role === 'Tagger';
const confirmed = (fx: GrantFixture) => withConfirmedGrants(fx, compileSample(fx.sample));
const holds = (c: C) =>
  operationBlocks(c)
    .map((f) => `${f.subject}:${f.code}`)
    .sort();

async function deployed(c: C, extra = ''): Promise<Db> {
  const db = await freshDb();
  await db.exec(sqlOf(withoutHeld(c)).migration);
  await db.exec(`insert into auth.users (id) values ('${W}'), ('${T}'), ('${NOBODY}');
    insert into public.user_roles values ('${W}', 'Writer'), ('${T}', 'Tagger');
    insert into public.boards (id, name) values ('${B1}', 'Board');
    insert into public.cards (id, board_id, title, label) values ('${K1}', '${B1}', 't', 'l');
    ${extra}`);
  return db;
}

/** Every probe as every user: `who probe=result`. */
async function matrix(db: Db): Promise<string[]> {
  const out: string[] = [];
  for (const [who, id] of [
    ['writer', W],
    ['tagger', T],
    ['nobody', NOBODY],
  ] as const)
    for (const [name, sql] of Object.entries(PROBES))
      out.push(`${who} ${name}=${rows(await asUser(db, id, sql))}`);
  return out;
}
const all = (v: string) =>
  ['writer', 'tagger', 'nobody'].flatMap((w) => Object.keys(PROBES).map((p) => `${w} ${p}=${v}`));

describe(`R-D cross-actor direct writes (${testEngine()})`, () => {
  it('both roles confirmed with every field: nothing pooled, every write op held and refused', async () => {
    const c = confirmed(deskBoth);
    expect(holds(c)).toEqual([
      'addCard:direct-fields-unenforced',
      'fileCard:direct-fields-unenforced',
      'labelCard:direct-fields-unenforced',
      'retitleCard:direct-fields-unenforced',
    ]);
    const db = await deployed(c);
    expect((await columnRights(db, 'authenticated', 'UPDATE')).get('cards')).toBeUndefined();
    expect((await columnRights(db, 'authenticated', 'INSERT')).get('cards')).toBeUndefined();
    expect(await tableRights(db, 'authenticated', 'UPDATE')).toEqual([]);
    expect(await matrix(db)).toEqual(all(DENIED));
    await db.close();
  }, 120_000);

  it('mutation: the pooled (union) grant restored lets a writer change the label', async () => {
    const pooled = `grant insert ("board_id", "title", "label"), update ("title", "label") on public.cards to authenticated;`;
    const db = await deployed(confirmed(deskBoth), pooled);
    const m = await matrix(db);
    // The row policies admit both roles, so only the column grant kept them apart.
    for (const borrowed of ['writer label=rows:1', 'tagger title=rows:1', 'writer addLabel=rows:1'])
      expect(m).toContain(borrowed);
    expect(m.filter((x) => x.startsWith('nobody'))).not.toContain('nobody title=rows:1');
    await db.close();
  }, 120_000);

  it('proposed grants only: every write op held (unresolved), nothing granted', async () => {
    const c = compileSample(desk);
    expect(holds(c).filter((h) => !h.startsWith('listCards'))).toEqual([
      'addCard:unresolved-permission',
      'fileCard:unresolved-permission',
      'labelCard:unresolved-permission',
      'retitleCard:unresolved-permission',
    ]);
    const db = await deployed(c);
    expect(await matrix(db)).toEqual(all(DENIED));
    await db.close();
  }, 120_000);

  for (const [name, fx] of [
    [
      'revoked in a later revision',
      { ...deskBoth, name: 'desk-revoked', keep: (g: Grant) => !tagger(g) },
    ],
    ['never confirmed', deskWriters],
  ] as const)
    it(`taggers' grants ${name}: writers keep only the title, taggers nothing`, async () => {
      const c = confirmed(fx);
      const held = new Set(operationBlocks(c).map((f) => f.subject));
      for (const op of ['labelCard', 'fileCard']) expect(held.has(op), op).toBe(true);
      expect(held.has('retitleCard')).toBe(false);
      // listCards is held (taggers' read unconfirmed), so no read policy on cards or boards (the
      // update's linked-row check reads the board).
      // READ adds one in this test database only, so the column boundary itself is what is tested.
      const db = await deployed(c, READ);
      expect((await columnRights(db, 'authenticated', 'UPDATE')).get('cards')).toEqual(['title']);
      // addCard is held too (the board list it links to is not readable without listCards).
      expect((await columnRights(db, 'authenticated', 'INSERT')).get('cards')).toBeUndefined();
      const m = await matrix(db);
      expect(m.filter((l) => l.startsWith('writer'))).toEqual([
        'writer title=rows:1',
        `writer label=${DENIED}`,
        `writer both=${DENIED}`,
        `writer addTitle=${DENIED}`,
        `writer addLabel=${DENIED}`,
        `writer addBoth=${DENIED}`,
      ]);
      // Taggers and users without a role pass no write policy: no row changed, no column granted.
      for (const x of m.filter((l) => !l.startsWith('writer')))
        expect(x).toMatch(/=(rows:0|permission denied for table cards)$/);
      await db.close();
    }, 120_000);

  it('positive control: one role owning both operations may set both fields', async () => {
    const c = confirmed(deskSolo);
    expect(holds(c)).toEqual([]);
    const db = await deployed(c);
    expect((await columnRights(db, 'authenticated', 'UPDATE')).get('cards')).toEqual([
      'label',
      'title',
    ]);
    const m = await matrix(db);
    for (const p of Object.keys(PROBES)) expect(m).toContain(`writer ${p}=rows:1`);
    for (const x of m.filter((l) => !l.startsWith('writer')))
      expect(x).toMatch(/=(rows:0|new row violates)/);
    await db.close();
  }, 120_000);
});
