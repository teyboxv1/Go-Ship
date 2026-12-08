import type { StoredContractDraft } from '@go-ship/schemas';

/*
 * Stable recompilation (fix plan C1). The basis is split in two:
 * - aiBasis: what the AI draft depends on (spec, capabilities, guest checkout, tool backend
 *   facts, target, prompt);
 * - compileBasis: aiBasis + compiler + stack selection.
 * A new AI draft is made only when aiBasis changes. Go Ship's own prompt updates that keep old
 * drafts valid are listed (the prompt lineage), so they never re-draft an unchanged project.
 */

export interface StoredBasis {
  basis: string;
  compilerVersion: string;
  /** Null for rows stored before C1 (one combined basis, no draft). */
  aiBasis: string | null;
  draft: StoredContractDraft | null;
}

export interface CurrentBasis {
  compileBasis: string;
  /**
   * C2: the compile basis under each compatible earlier prompt (same compiler and selection). The
   * same draft compiled by the same compiler gives the same contract, so a revision stored under
   * one of these is current: a compatible prompt update alone never creates a revision.
   */
  compileBases: string[];
  /** aiBasis under the current prompt and under each compatible earlier prompt. */
  aiBases: string[];
  /** The pre-C1 combined basis under a given compiler, for each compatible prompt. */
  legacyBases: (compiler: string) => string[];
  compiler: string;
}

export type RecompilePlan =
  /** Nothing changed: the stored revision is current. */
  | { kind: 'cached' }
  /** Recompile from the stored AI draft (no AI call). */
  | { kind: 'from-draft'; draft: Extract<StoredContractDraft, { kind: 'ai' }> }
  /** Re-validate the stored contract (no AI call); keep or create its reconstruction. */
  | { kind: 'from-stored'; reconstruct: boolean }
  /** The AI inputs changed (or nothing is stored): ask the AI. */
  | { kind: 'draft' };

export function planRecompile(latest: StoredBasis | null, now: CurrentBasis): RecompilePlan {
  if (!latest) return { kind: 'draft' };
  if (latest.basis === now.compileBasis || now.compileBases.includes(latest.basis))
    return { kind: 'cached' };
  if (latest.aiBasis === null) {
    // Stored before C1: unchanged under its own compiler → upgrade, under this one → current.
    if (now.legacyBases(now.compiler).includes(latest.basis)) return { kind: 'cached' };
    if (now.legacyBases(latest.compilerVersion).includes(latest.basis))
      return { kind: 'from-stored', reconstruct: true };
    return { kind: 'draft' };
  }
  if (!now.aiBases.includes(latest.aiBasis)) return { kind: 'draft' };
  if (latest.draft?.kind === 'ai') return { kind: 'from-draft', draft: latest.draft };
  return { kind: 'from-stored', reconstruct: latest.draft === null };
}
