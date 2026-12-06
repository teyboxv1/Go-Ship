import type {
  BackendContractContent,
  LostDraftPart,
  StoredContractDraft,
  TargetSelection,
} from '@go-ship/schemas';

/*
 * Contracts stored before C1 have no draft: the AI's output was never kept. The first recompile
 * keeps a reconstructed input instead, built from the stored contract as compiled. It is labelled
 * as a reconstruction with what it cannot give back; nothing lost is invented back.
 */

/** Always listed: a stored contract cannot show whether any of these existed. */
export const LOST_BEFORE_C1: LostDraftPart[] = [
  'ai-wording-and-discarded-items',
  'invariant-rule-text',
  'unresolved-lines',
  'original-wording',
];

export function reconstructDraft(
  c: BackendContractContent,
  fromRevision: number,
): Extract<StoredContractDraft, { kind: 'reconstructed' }> {
  return {
    kind: 'reconstructed',
    fromRevision,
    compiler: c.compilerVersion,
    lost: LOST_BEFORE_C1,
    input: structuredClone({
      entities: c.entities,
      operations: c.operations,
      invariants: c.invariants,
      stateMachines: c.stateMachines,
      queryPatterns: c.queryPatterns,
    }),
  };
}

/**
 * The stored contract with a new stack selection of the same target (variant, reasons, blocked):
 * what recompiling a reconstruction changes. A different target needs a new draft.
 */
export function withSelection(
  c: BackendContractContent,
  s: TargetSelection,
): BackendContractContent {
  if (s.target !== c.target)
    throw new Error(`A reconstruction cannot change the target (${c.target} → ${s.target}).`);
  const next: BackendContractContent = { ...c, reasons: s.reasons, blocked: s.blocked };
  if (s.variant) next.variant = s.variant;
  else delete next.variant;
  return next;
}
