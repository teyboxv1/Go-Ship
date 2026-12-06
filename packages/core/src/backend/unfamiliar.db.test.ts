import { ownerPathText } from './versions/field-refs';
import { uniqueColumns } from './resolve';
import { describe, expect, it } from 'vitest';
import { freshDb, sqlOf, tap } from './compile/test-db';
import { compileSample } from './test-compile';
import { UNFAMILIAR, grove, huddle, review, workflow } from './test-fixtures-unfamiliar';
import { contractBlocked, operationBlocks, validateContract } from './validate';

/*
 * The five audit fixtures (fix plan C0 task 11). Each test first shows that the audited defect is
 * caught (it reproduced on the pre-C0 compiler, commit ccf2a2b: see the C0 report), then what C0
 * generates instead. Everything must still migrate on real Postgres (PGlite).
 */

const codes = (c: ReturnType<typeof compileSample>) => contractBlocked(c).map((f) => f.code);

describe('unfamiliar fixtures — audited defects are caught', () => {
  it('review: a key naming the owner alias resolves; a raw alias key would fail validation', () => {
    const c = compileSample(review);
    const rev = c.entities.find((e) => e.name === 'Review')!;
    expect(rev.uniques.map((g) => uniqueColumns(rev, g))).toContainEqual([
      'manuscript_id',
      'reviewer_id',
    ]);
    // The audited output: the key kept the raw alias (`reviewer`), and Postgres refused it.
    const broken = structuredClone(c);
    // v2: a key is typed references; a raw alias is a field Review does not have.
    broken.entities.find((e) => e.name === 'Review')!.uniques = [
      [
        { entity: 'Review', field: 'manuscript' },
        { entity: 'Review', field: 'reviewerAlias' },
      ],
    ];
    expect(codes(validateContract({ ...broken, validation: [] }))).toContain('unresolved-ref');
  });

  it('huddle: `participant` resolves to the owner column; the raw key would fail validation', () => {
    const c = compileSample(huddle);
    const pres = c.entities.find((e) => e.name === 'Presence')!;
    expect(pres.uniques.map((g) => uniqueColumns(pres, g))).toContainEqual([
      'session_id',
      'participant_id',
    ]);
    const broken = structuredClone(c);
    broken.entities.find((e) => e.name === 'Presence')!.uniques = [
      [
        { entity: 'Presence', field: 'session' },
        { entity: 'Presence', field: 'participantAlias' },
      ],
    ];
    expect(codes(validateContract({ ...broken, validation: [] }))).toContain('unresolved-ref');
    // R3 (only present participants read signals) has no policy at all now: it cannot read as done.
    expect(
      contractBlocked(c)
        .map((f) => f.message)
        .join(' '),
    ).toMatch(/INV-3 \(R3\)/);
  });

  it('workflow: the existing `approver uuid` is the owner (no approver_id); R4 without a unique blocks', () => {
    const c = compileSample(workflow);
    const approval = c.entities.find((e) => e.name === 'Approval')!;
    expect(approval.fields.filter((f) => /^approver/.test(f.column)).map((f) => f.column)).toEqual([
      'approver',
    ]);
    expect(approval.owner.via).toBe('self');
    expect(ownerPathText(c.entities, approval.owner.path)).toBe('approvals.approver');
    expect(
      contractBlocked(c)
        .map((f) => f.message)
        .join(' '),
    ).toMatch(/INV-4 \(R4\)/);
  });

  it('grove: R1 "one active pledge per sapling" with no artifact blocks the contract', () => {
    const c = compileSample(grove);
    expect(codes(c)).toContain('invariant-unenforced');
    expect(
      contractBlocked(c)
        .map((f) => f.message)
        .join(' '),
    ).toMatch(/INV-1 \(R1\).*Pledge\(sapling\)/);
  });

  it('no fixture grants `all` on owned or tenant rows, and every hold names its operation', () => {
    for (const s of UNFAMILIAR) {
      const c = compileSample(s);
      expect(c.validation.filter((f) => f.code === 'unscoped-all')).toEqual([]);
      for (const f of operationBlocks(c))
        expect(c.operations.map((o) => o.id)).toContain(f.subject);
    }
  });
});

describe('unfamiliar fixtures on real Postgres (PGlite)', () => {
  for (const s of UNFAMILIAR)
    it(`${s.name}: migration applies twice and its pgTAP suite passes`, async () => {
      const { migration, tests } = sqlOf(compileSample(s));
      const db = await freshDb();
      await db.exec(migration);
      await db.exec(migration);
      const lines = await tap(db, tests);
      expect(lines.filter((l) => l.startsWith('not ok'))).toEqual([]);
      expect(lines.length).toBeGreaterThan(3);
      await db.close();
    }, 60_000);
});
