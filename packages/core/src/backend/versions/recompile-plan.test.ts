import type { StoredContractDraft } from '@go-ship/schemas';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readContractContent } from './read-contract';
import { planRecompile, type CurrentBasis, type StoredBasis } from './recompile-plan';
import { LOST_BEFORE_C1, reconstructDraft, withSelection } from './reconstruct';

/* C1 checkpoint A: when Go Ship may recompile without AI, and what it keeps for a pre-C1 row. */

const now: CurrentBasis = {
  compileBasis: 'compile-now',
  // The compile basis under the compatible earlier prompt (same compiler and selection).
  compileBases: ['compile-now', 'compile-earlier-prompt'],
  // The current prompt first, then a compatible earlier prompt (Go Ship's own prompt update).
  aiBases: ['ai-now', 'ai-earlier-prompt'],
  legacyBases: (c) => [`legacy-${c}-now`, `legacy-${c}-earlier-prompt`],
  compiler: 'b5.6',
};

const aiDraft: StoredContractDraft = {
  kind: 'ai',
  promptHash: 'p',
  model: 'fake',
  revision: 1,
  draft: {
    operations: [],
    invariants: [],
    stateMachines: [],
    queryPatterns: [],
    ownership: [],
    checks: [],
    derived: [],
  },
};
const row = (x: Partial<StoredBasis>): StoredBasis => ({
  basis: 'compile-old',
  compilerVersion: 'b5.5',
  aiBasis: 'ai-now',
  draft: aiDraft,
  ...x,
});

describe('planRecompile', () => {
  it('asks the AI only when nothing is stored', () => {
    expect(planRecompile(null, now)).toEqual({ kind: 'draft' });
  });

  it('keeps a revision whose compile basis is current', () => {
    expect(planRecompile(row({ basis: 'compile-now' }), now)).toEqual({ kind: 'cached' });
  });

  it('keeps a revision when only Go Ship changed its prompt compatibly (C2: no new revision)', () => {
    expect(planRecompile(row({ basis: 'compile-earlier-prompt' }), now)).toEqual({
      kind: 'cached',
    });
  });

  it('recompiles from the stored AI draft when only compile inputs changed', () => {
    expect(planRecompile(row({}), now)).toEqual({ kind: 'from-draft', draft: aiDraft });
  });

  it('does not re-draft when only Go Ship changed its prompt (lineage)', () => {
    expect(planRecompile(row({ aiBasis: 'ai-earlier-prompt' }), now)).toEqual({
      kind: 'from-draft',
      draft: aiDraft,
    });
  });

  it('re-drafts when the AI inputs changed', () => {
    expect(planRecompile(row({ aiBasis: 'ai-other-spec' }), now)).toEqual({ kind: 'draft' });
  });

  it('re-validates a stored reconstruction instead of drafting', () => {
    const r = reconstructDraft(stored(), 2);
    expect(planRecompile(row({ draft: r }), now)).toEqual({
      kind: 'from-stored',
      reconstruct: false,
    });
  });

  describe('rows stored before C1 (no AI basis, no draft)', () => {
    const legacy = (basis: string, compilerVersion = 'b5.5') =>
      row({ basis, compilerVersion, aiBasis: null, draft: null });

    it('are current when their basis matches under this compiler, with either prompt', () => {
      expect(planRecompile(legacy('legacy-b5.6-now', 'b5.6'), now)).toEqual({ kind: 'cached' });
      expect(planRecompile(legacy('legacy-b5.6-earlier-prompt', 'b5.6'), now)).toEqual({
        kind: 'cached',
      });
    });

    it('upgrade without AI, with a reconstruction, when only the compiler changed', () => {
      expect(planRecompile(legacy('legacy-b5.5-earlier-prompt'), now)).toEqual({
        kind: 'from-stored',
        reconstruct: true,
      });
    });

    it('are re-drafted when their inputs changed (or their prompt is not in the lineage)', () => {
      expect(planRecompile(legacy('legacy-b5.5-unknown-prompt'), now)).toEqual({ kind: 'draft' });
    });
  });
});

/** A real b5.4 contract, read as v2 (the v1 → v2 reader). */
const stored = () =>
  readContractContent(
    JSON.parse(
      readFileSync(join(__dirname, '..', '__fixtures__', 'b5.4', 'barber.contract.json'), 'utf8'),
    ),
  );

describe('reconstructDraft', () => {
  it('is labelled a reconstruction with everything it cannot give back', () => {
    const c = stored();
    const r = reconstructDraft(c, 4);
    expect(r).toMatchObject({
      kind: 'reconstructed',
      fromRevision: 4,
      compiler: c.compilerVersion,
    });
    expect(r.lost).toEqual(LOST_BEFORE_C1);
    expect(r.input.operations).toEqual(c.operations);
    expect(r.input.entities).toEqual(c.entities);
    // A copy: later changes to the contract never reach the stored reconstruction.
    r.input.operations[0]!.id = 'changed';
    expect(c.operations[0]!.id).not.toBe('changed');
  });
});

describe('withSelection', () => {
  it('changes variant, reasons and blocked, never the target', () => {
    const c = stored();
    const next = withSelection(c, {
      target: c.target,
      variant: 'hono',
      reasons: ['r'],
      blocked: [],
    });
    expect(next).toMatchObject({ variant: 'hono', reasons: ['r'], blocked: [] });
    expect(
      withSelection(next, { target: c.target, reasons: [], blocked: [] }).variant,
    ).toBeUndefined();
    expect(() => withSelection(c, { target: 'laravel', reasons: [], blocked: [] })).toThrow(
      /cannot change the target/,
    );
  });
});
