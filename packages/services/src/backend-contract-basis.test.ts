import { contractPromptHashes, promptHash } from '@go-ship/ai';
import type { CapabilityProfile } from '@go-ship/schemas';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { currentBasis, legacyBasis, type ContractBasisInputs } from './backend-contract-basis';

/* C1 checkpoint A: the split basis, and the pre-C1 formula it must still recognise. */

const inputs = (x: Partial<ContractBasisInputs> = {}): ContractBasisInputs => ({
  spec: 'spec-1',
  caps: {} as CapabilityProfile,
  selection: { target: 'typescript', variant: 'hono', reasons: ['r'], blocked: [] },
  guestAllowed: false,
  toolBackend: null,
  ...x,
});

describe('contract bases', () => {
  it('recognises rows stored before C1: the same hash the C0 service wrote', () => {
    const i = inputs();
    const prompt = promptHash('backend-contract');
    // backend-contract.service before C1: hash({ ...inputs, prompt, compiler }).
    const before = createHash('sha256')
      .update(JSON.stringify({ ...i, prompt, compiler: 'b5.5' }))
      .digest('hex')
      .slice(0, 16);
    expect(legacyBasis(i, prompt, 'b5.5')).toBe(before);
    expect(currentBasis(i, 'b5.6').legacyBases('b5.5')).toContain(before);
  });

  it('keeps the AI basis when only the compiler or the stack variant changes', () => {
    const a = currentBasis(inputs(), 'b5.5');
    const b = currentBasis(
      inputs({ selection: { target: 'typescript', variant: 'next', reasons: [], blocked: [] } }),
      'b5.6',
    );
    expect(b.aiBasis).toBe(a.aiBasis);
    expect(b.compileBasis).not.toBe(a.compileBasis);
  });

  it('changes the AI basis when the spec, the target or the tool backend changes', () => {
    const a = currentBasis(inputs(), 'b5.5').aiBasis;
    expect(currentBasis(inputs({ spec: 'spec-2' }), 'b5.5').aiBasis).not.toBe(a);
    expect(
      currentBasis(inputs({ selection: { target: 'laravel', reasons: [], blocked: [] } }), 'b5.5')
        .aiBasis,
    ).not.toBe(a);
    expect(currentBasis(inputs({ toolBackend: { targets: [] } }), 'b5.5').aiBasis).not.toBe(a);
  });

  it('accepts an AI basis made under any prompt of the lineage', () => {
    const b = currentBasis(inputs(), 'b5.5');
    expect(b.aiBases).toHaveLength(contractPromptHashes().length);
    expect(b.aiBases[0]).toBe(b.aiBasis);
  });
});
