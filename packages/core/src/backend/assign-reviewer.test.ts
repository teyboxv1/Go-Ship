import { describe, expect, it } from 'vitest';
import { operationNeeds } from './access/needs';
import { adapterMap } from './api/adapter-map';
import { compileRpcs } from './compile';
import { compileSample } from './test-compile';
import { review } from './test-fixtures-unfamiliar';
import { heldOperations, withoutHeld } from './validate';

/*
 * The assignReviewer decision (C1 checkpoint B). Real semantics: create an Assignment and move
 * Manuscript.status submitted → in_review (the review sample's state machine). b5.5 compiled it as
 * an update of an existing Assignment and never moved the manuscript; C0 held it. Now: declared
 * `create` on Assignment, the second write is represented and needed, and it stays held.
 */

describe('assignReviewer (C1 checkpoint B decision)', () => {
  for (const target of ['supabase', 'typescript', 'laravel'] as const)
    it(`${target}: create on Assignment, also moves Manuscript.status, held with no grant`, () => {
      const c = compileSample(review, target);
      const op = c.operations.find((o) => o.id === 'assignReviewer')!;
      expect([op.effect, op.effectSource, op.target.entity]).toEqual([
        'create',
        'declared',
        'Assignment',
      ]);
      const move = c.stateMachines.find((m) => m.entity === 'Manuscript')!;
      expect(move.transitions).toContainEqual(
        expect.objectContaining({
          from: 'submitted',
          to: 'in_review',
          operation: 'assignReviewer',
        }),
      );
      const needs = operationNeeds(c).filter((n) => n.op.id === 'assignReviewer');
      expect(needs.map((n) => `${n.action} ${n.entity}`)).toEqual(
        expect.arrayContaining(['create Assignment', 'update Manuscript']),
      );
      expect(needs.some((n) => n.action === 'update' && n.entity === 'Assignment')).toBe(false);
      expect(heldOperations(c).has('assignReviewer')).toBe(true);
      const codes = c.validation
        .filter((f) => f.subject === 'assignReviewer' && f.status === 'failed')
        .map((f) => f.code);
      expect(codes.sort()).toEqual(['effect-unsupported', 'unresolved-permission']);
      // Held: nothing is generated for it, and no policy grants its writes.
      expect(compileRpcs(c).some((r) => r.operation === 'assignReviewer')).toBe(false);
      expect(adapterMap(withoutHeld(c)).some((a) => a.operation === 'assignReviewer')).toBe(false);
      expect(
        c.policies.some(
          (p) => p.entity === 'Manuscript' && p.action === 'update' && p.role === 'Editor',
        ),
      ).toBe(false);
    });
});
