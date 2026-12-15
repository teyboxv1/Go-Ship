/*
 * V1 (option B): the note a rule file carries when its operation needs rules only the app's own
 * code enforces. Nothing is added for other operations (their files stay as before).
 */

/** Comment lines (without the comment marker) for an operation's `requires`. */
export function requiredNote(op: { id: string; requires?: string[] }, tests: string): string[] {
  if (!op.requires?.length) return [];
  const ids = op.requires.join(', ');
  return [
    `REQUIRED before ${op.id} runs: ${ids}. The server refuses ${op.id} (501 needs_implementation)`,
    `until this file is marked done. Build each rule below, then mark it done.`,
    `Acceptance tests: one or more tests in ${tests} whose names start with the rule id`,
    `(e.g. "[${op.requires[0]}] refuses …" and "[${op.requires[0]}] allows …"). Go Ship counts only tests that ran and passed.`,
  ];
}
