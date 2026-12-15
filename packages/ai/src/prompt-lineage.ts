import { promptHash } from './template';

/*
 * Earlier backend-contract prompt versions whose drafts stay valid inputs for the current
 * compiler (fix plan C1, stable recompilation). A project drafted under one of these is not
 * re-drafted (no AI call) just because Go Ship changed its own prompt. Each version is listed with
 * the hash of its LF and its CRLF checkout (Windows), since the hash is of the file's bytes.
 *
 * When the prompt changes: add the new version's hashes here if old drafts stay valid; leave the
 * old hashes out only when they must be re-drafted. The lineage test fails until you decide.
 */
const CONTRACT_PROMPT_LINEAGE: readonly string[] = [
  // 4be9a8e (b5.5, C0): the prompt every contract stored before C1 was drafted with.
  'd58fcd4ef35a',
  'fa8cb165ca76',
  // C1 checkpoint B: operations declare their effect. Drafts from the prompt above stay valid —
  // their operations compile with an effect inferred from structure or, failing that, from the
  // old name rule, marked `legacy-inferred` for review (no re-draft, no AI call).
  '97aa2e2d9dbb',
  '9b54c89cfecc',
  // C2 checkpoint A: the draft also proposes permissions. Drafts from the prompts above stay
  // valid — they propose none, and their grants are proposed from the contract's own policies.
  '4708cb96a6a5',
  'ef205334a063',
  // C3 checkpoint A: every rule is typed (kind, spec, critical). Drafts from the prompts above
  // stay valid — their rules are typed from Go Ship's own structures only, the rest unresolved.
  '6fb2f15c5168',
  '4dc67e06df60',
  // V1 (C4): the prompt says what Go Ship can enforce. Drafts from the prompts above stay valid —
  // they compile as before, and holds are decided the same way for every draft.
  'c3118eeedcbb',
  '8a3e4e252a5a',
  // V1 (option B): notifications and other after-the-action work are `job` rules (never critical).
  '793c4baa3874',
  '97436a0e4ed4',
  // V1 (C5): `fields` limits the writes of an entry; a field-limited read is its own entry. Drafts
  // from the prompts above stay valid — the compiler reads their entries the same way.
  '9f096b9c3a24',
  '61a5fd9df332',
  // A query says whose rows it returns (`ownerId=me`). Drafts from the prompts above stay valid —
  // theirs is read from what the query filters by or, failing that, from its name (for review).
  'f52d303a08a7',
  '91420f94d3f9',
];

/** The current backend-contract prompt hash first, then every compatible earlier one. */
export function contractPromptHashes(): string[] {
  return [...new Set([promptHash('backend-contract'), ...CONTRACT_PROMPT_LINEAGE])];
}

/** Is the current prompt itself in the lineage (so the next change keeps its drafts)? */
export const currentPromptListed = () =>
  CONTRACT_PROMPT_LINEAGE.includes(promptHash('backend-contract'));
