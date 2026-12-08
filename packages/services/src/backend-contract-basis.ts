import { contractPromptHashes, promptHash } from '@go-ship/ai';
import type { CurrentBasis } from '@go-ship/core';
import type { CapabilityProfile, TargetSelection } from '@go-ship/schemas';
import { createHash } from 'node:crypto';

/*
 * The contract's cache bases (fix plan C1). aiBasis = what the AI draft depends on;
 * compileBasis = aiBasis + compiler + stack selection, so it covers every input the single
 * pre-C1 basis had. The pre-C1 formula is kept to recognise rows stored before C1.
 */

/** Every input of the contract, computed by code (no AI). Key order is part of the legacy hash. */
export interface ContractBasisInputs {
  spec: string;
  caps: CapabilityProfile;
  selection: TargetSelection;
  guestAllowed: boolean;
  toolBackend: unknown;
}

export const hash = (x: unknown) =>
  createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);

const aiBasisOf = (i: ContractBasisInputs, prompt: string) =>
  hash({
    spec: i.spec,
    caps: i.caps,
    guestAllowed: i.guestAllowed,
    toolBackend: i.toolBackend,
    // The draft is written for a target (the prompt names it); variant and reasons are compile-only.
    target: i.selection.target,
    prompt,
  });

/** The single basis rows had before C1 (`{ ...inputs, prompt, compiler }`, in this key order). */
export const legacyBasis = (i: ContractBasisInputs, prompt: string, compiler: string) =>
  hash({
    spec: i.spec,
    caps: i.caps,
    selection: i.selection,
    guestAllowed: i.guestAllowed,
    toolBackend: i.toolBackend,
    prompt,
    compiler,
  });

/** The current bases of a project's inputs under `compiler`. */
export function currentBasis(
  i: ContractBasisInputs,
  compiler: string,
): CurrentBasis & { aiBasis: string; promptHash: string } {
  const prompts = contractPromptHashes();
  const aiBasis = aiBasisOf(i, promptHash('backend-contract'));
  return {
    aiBasis,
    promptHash: promptHash('backend-contract'),
    compileBasis: hash({ ai: aiBasis, selection: i.selection, compiler }),
    compileBases: prompts.map((p) =>
      hash({ ai: aiBasisOf(i, p), selection: i.selection, compiler }),
    ),
    aiBases: prompts.map((p) => aiBasisOf(i, p)),
    legacyBases: (c: string) => prompts.map((p) => legacyBasis(i, p, c)),
    compiler,
  };
}
