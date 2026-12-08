import type { BackendContractContent, Grant } from '@go-ship/schemas';

/**
 * The proposal a decision was made on, from the newest revision that still had it (the AI draft
 * or Go Ship's own question), so undoing a decision asks the question again instead of losing it.
 */
export function proposalOf(id: string, revisions: BackendContractContent[]): Grant | null {
  for (const r of [...revisions].reverse()) {
    const g = r.grants.find((x) => x.id === id && x.source.kind !== 'decision');
    if (g)
      return { ...g, status: g.status === 'confirmed' ? 'proposed' : g.status, confirmation: null };
  }
  return null;
}
