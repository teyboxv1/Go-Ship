import { describe, expect, it } from 'vitest';
import { asUser, freshDb, sqlOf, uid, type Db } from './compile/test-db';
import { chainOf, decide, heldOf, type Choice } from './decisions/test-decide';
import { decisionViews } from './decisions/view';
import { visibilityState } from './rules/visibility';
import { compileSample } from './test-compile';
import { marketplace } from './test-fixtures';
import { directory, directoryPublic, liveListings } from './test-fixtures-visibility';
import { operationBlocks } from './validate';

/*
 * C0 release fixes, on PGlite with the emitted migration:
 * - sensitive public reads: a missing personal-data flag never makes rows readable by everyone;
 * - false rule enforcement: an unfiltered `all` read never counts as carrying an `rls` rule.
 */

const [member, other] = [uid(1), uid(2)];

const refused = (r: Awaited<ReturnType<typeof asUser>>) =>
  'error' in r
    ? /permission denied|row-level security|does not exist/i.test(r.error)
    : r.rows.length === 0 && r.count === 0;
const rowsOf = (r: Awaited<ReturnType<typeof asUser>>) => ('error' in r ? -1 : r.rows.length);

async function directoryDb(migration: string): Promise<Db> {
  const db = await freshDb();
  await db.exec(migration);
  await db.exec(`
    insert into auth.users (id) values ('${member}'), ('${other}');
    insert into public.user_roles (user_id, role) values ('${member}', 'Member'), ('${other}', 'Member');
    insert into public.items (id, name, price) values ('${uid(100)}', 'Mug', 12);
    insert into public.residents (id, display_name, home_location, diagnosis, ssn_last4)
      values ('${uid(200)}', 'R. Doe', '12 Elm St', 'HIV positive', '1234');
    insert into public.posts (id, body, member_id) values ('${uid(300)}', 'mine', '${member}'), ('${uid(301)}', 'theirs', '${other}');`);
  return db;
}

describe('sensitive data under unfamiliar names (directory)', () => {
  it('holds signed-in reads of a table no public screen shows; the public catalog stays readable', () => {
    const c = compileSample(directory);
    expect(
      operationBlocks(c)
        .map((f) => f.subject)
        .sort(),
    ).toEqual(['listResidents', 'residentStats']);
    expect(operationBlocks(c)[0]!.message).toMatch(/no public screen shows them/);
    expect(c.policies.filter((p) => p.entity === 'Resident')).toEqual([]);
    expect(c.policies.some((p) => p.entity === 'Item' && p.role === 'anon')).toBe(true);
  });

  it('in the database: nobody reads residents, through the table or the totals function', async () => {
    const db = await directoryDb(sqlOf(compileSample(directory)).migration);
    for (const user of [null, member]) {
      expect(
        refused(await asUser(db, user, `select diagnosis, ssn_last4 from public.residents`)),
      ).toBe(true);
      expect(refused(await asUser(db, user, `select public.resident_stats('{}'::jsonb)`))).toBe(
        true,
      );
    }
    // Positive controls: the public catalog, and a member's own posts (not another member's).
    expect(rowsOf(await asUser(db, null, `select * from public.items`))).toBe(1);
    expect(rowsOf(await asUser(db, member, `select * from public.items`))).toBe(1);
    expect(rowsOf(await asUser(db, member, `select * from public.posts`))).toBe(1);
    expect(
      refused(await asUser(db, member, `select * from public.posts where id = '${uid(301)}'`)),
    ).toBe(true);
    await db.close();
  }, 60_000);

  it('an explicit public screen makes residents public, and every field is spelled out', async () => {
    const c = compileSample(directoryPublic);
    expect(operationBlocks(c)).toEqual([]);
    const notice = c.validation.find((f) => f.code === 'public-read' && f.subject === 'Resident');
    expect(notice?.status).toBe('judgment');
    expect(notice?.message).toMatch(/diagnosis, ssn_last4/);
    const db = await directoryDb(sqlOf(c).migration);
    expect(rowsOf(await asUser(db, null, `select * from public.residents`))).toBe(1);
    await db.close();
  }, 60_000);

  it('mutation: the pre-fix rule (catalog read for every signed-in caller) exposes the diagnosis', async () => {
    const c = compileSample(directory);
    const wide = {
      ...c,
      policies: [
        ...c.policies,
        {
          entity: 'Resident',
          action: 'read' as const,
          role: 'Member',
          condition: 'all' as const,
          where: [],
        },
      ],
    };
    const db = await directoryDb(sqlOf(wide).migration);
    expect(rowsOf(await asUser(db, member, `select diagnosis from public.residents`))).toBe(1);
    await db.close();
  }, 60_000);
});

async function listingsDb(migration: string): Promise<Db> {
  const db = await freshDb();
  await db.exec(migration);
  await db.exec(`
    insert into public.stores (id, name) values ('${uid(10)}', 'S');
    insert into public.listings (id, title, price, status, store_id) values
      ('${uid(20)}', 'Live', 1, 'live', '${uid(10)}'), ('${uid(21)}', 'Draft', 1, 'draft', '${uid(10)}');
    insert into auth.users (id) values ('${member}');`);
  return db;
}

describe('rls rules are never satisfied by an unfiltered policy (marketplace R1)', () => {
  it('R1 on the table with an unfiltered browse: the browse is held, no `all` read remains', () => {
    const c = compileSample(marketplace);
    const held = operationBlocks(c);
    // C2-D: with no listing readable by buyers, the offer (which names a listing) is held too.
    expect([...new Set(held.map((f) => f.subject))]).toEqual(['browseListings', 'makeOffer']);
    expect(held.find((f) => f.subject === 'makeOffer')!.code).toBe('linked-row-unreadable');
    expect(held[0]!.message).toMatch(/INV-1 \(R1\)/);
    // C2 remediation: allowing every permission (visitors read every listing) never makes the
    // browse executable: the read is wider than R1, so the browse is held for the rule.
    const yes: Choice = { choice: 'confirm', acknowledgeBroad: true, acknowledgeRole: true };
    const all = decide(
      chainOf(c),
      ...decisionViews(c)
        .filter((d) => !d.unsupportedReasons.length)
        .map((d) => [d.grant, yes] as [string, Choice]),
    ).latest;
    expect(heldOf(all)).toContain('browseListings');
    expect(
      all.validation.some(
        (f) => f.subject === 'browseListings' && f.code === 'critical-rule-unenforced',
      ),
    ).toBe(true);
    expect(
      all.policies.filter((p) => p.entity === 'Listing' && p.condition === 'all' && !p.where.length),
    ).toEqual([]);
    expect(
      c.policies.filter((p) => p.entity === 'Listing' && p.condition === 'all' && !p.where.length),
    ).toEqual([]);
    expect(
      visibilityState(
        c,
        c.invariants.find((v) => v.source === 'R1')!,
      ),
    ).not.toBe('established');
  });

  it('in the database: draft listings are not visible to visitors or signed-in users', async () => {
    const db = await listingsDb(sqlOf(compileSample(marketplace)).migration);
    for (const user of [null, member])
      expect(
        refused(await asUser(db, user, `select * from public.listings where status = 'draft'`)),
      ).toBe(true);
    await db.close();
  }, 60_000);

  it('R1 tied to Listing(status) with a status = live filter is established, and drafts stay hidden', async () => {
    const c = compileSample(liveListings);
    expect(operationBlocks(c)).toEqual([]);
    expect(
      visibilityState(
        c,
        c.invariants.find((v) => v.source === 'R1')!,
      ),
    ).toBe('established');
    const db = await listingsDb(sqlOf(c).migration);
    for (const user of [null, member]) {
      expect(rowsOf(await asUser(db, user, `select * from public.listings`))).toBe(1);
      expect(
        refused(await asUser(db, user, `select * from public.listings where status = 'draft'`)),
      ).toBe(true);
    }
    await db.close();
  }, 60_000);

  it('an unrelated policy on the table does not establish another rule (R2 on Offer stays unproven)', () => {
    const c = compileSample(liveListings);
    const r2 = c.invariants.find((v) => v.source === 'R2')!;
    expect(c.policies.some((p) => p.entity === 'Offer')).toBe(true);
    expect(visibilityState(c, r2)).toBe('unproven');
  });

  it('mutation: an unfiltered `all` read on Listing (the pre-fix policy) shows the draft again', async () => {
    const c = compileSample(liveListings);
    const wide = {
      ...c,
      policies: c.policies.map((p) =>
        p.entity === 'Listing' && p.condition === 'all' ? { ...p, where: [] } : p,
      ),
    };
    const db = await listingsDb(sqlOf(wide).migration);
    expect(
      rowsOf(await asUser(db, null, `select * from public.listings where status = 'draft'`)),
    ).toBe(1);
    await db.close();
  }, 60_000);
});
