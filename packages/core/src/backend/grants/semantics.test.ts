import { GrantSchema, type Grant } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { compileSample } from '../test-compile';
import { perfume } from '../test-fixtures';
import {
  canonicalGrant,
  confirmationHolds,
  effectiveStatus,
  grantId,
  grantSemantics,
} from './semantics';

/* C2-A, correction 2: a confirmation is bound to the grant's canonical meaning. */

const published = compileSample(perfume).grants.find(
  (g) => g.principal.kind === 'anonymous' && g.entity === 'Perfume',
)!;

const confirm = (g: Grant): Grant => ({
  ...g,
  status: 'confirmed',
  confirmation: {
    revision: 1,
    semantics: grantSemantics(g),
    context: 'ctx',
    by: 'editor-1',
    at: 't',
    choice: 'yes',
  },
});

describe('grant semantics', () => {
  it('is a valid grant whose id is the hash of its meaning', () => {
    expect(GrantSchema.parse(published)).toEqual(published);
    expect(published.id).toBe(grantId(published));
    expect(published.id).toMatch(/^G-[0-9a-f]{8}$/);
  });

  it('ignores order that carries no meaning, and provenance and status', () => {
    const two = {
      ...published,
      where: [
        ...published.where,
        { kind: 'in' as const, field: { entity: 'Perfume', field: 'name' }, values: ['b', 'a'] },
      ],
    };
    const swapped = {
      ...two,
      where: [...two.where]
        .reverse()
        .map((c) => (c.kind === 'in' ? { ...c, values: ['a', 'b'] } : c)),
      source: { kind: 'decision' as const, ref: 'D-1' },
      status: 'unresolved' as const,
    };
    expect(grantSemantics(swapped)).toBe(grantSemantics(two));
  });

  it('changes with every material part', () => {
    const base = grantSemantics(published);
    const changes: Partial<Grant>[] = [
      { principal: { kind: 'signed-in' } },
      { action: 'update' },
      { scope: { kind: 'none' } },
      { where: [] },
      { fields: { kind: 'list', fields: [{ entity: 'Perfume', field: 'name' }] } },
      { preconditions: [{ kind: 'unsupported', text: 'x' }] },
      { entity: 'Tag' },
    ];
    for (const ch of changes) expect(grantSemantics({ ...published, ...ch })).not.toBe(base);
    expect(canonicalGrant(published)).toContain('Perfume.published=true');
  });
});

describe('confirmation integrity', () => {
  it('holds only for exactly the semantics that were confirmed', () => {
    const ok = confirm(published);
    expect(confirmationHolds(ok)).toBe(true);
    expect(effectiveStatus(ok)).toBe('confirmed');
    // Widened: the published-only slice is dropped. The stored confirmation no longer applies.
    const widened: Grant = { ...ok, where: [] };
    expect(confirmationHolds(widened)).toBe(false);
    expect(effectiveStatus(widened)).toBe('proposed');
    // Even a narrowing is a different meaning and needs its own confirmation.
    const narrowed: Grant = { ...ok, scope: { kind: 'none' } };
    expect(effectiveStatus(narrowed)).toBe('proposed');
  });

  it('never treats a status without a confirmation as confirmed', () => {
    expect(effectiveStatus({ ...published, status: 'confirmed', confirmation: null })).toBe(
      'proposed',
    );
  });

  it('keeps a grant with an unresolved part unresolved, confirmed or not', () => {
    const odd = confirm({ ...published, where: [{ kind: 'unsupported', text: 'price > 3' }] });
    expect(effectiveStatus(odd)).toBe('unresolved');
    expect(effectiveStatus({ ...confirm(published), unresolvedReasons: ['x'] })).toBe('unresolved');
  });
});
