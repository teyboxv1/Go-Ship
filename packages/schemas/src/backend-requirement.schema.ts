import { z } from 'zod';

/**
 * One requirement of the confirmed spec, tied to the backend operations it is about. The contract
 * carries it so the operation's rule file, the acceptance list and Build Check all see it: a rule
 * written only in a document is easily missed.
 */
export const SpecRequirementSchema = z.object({
  /** The spec rule (`R3`). */
  id: z.string(),
  /** The outcome, as confirmed: "Given …, when …: …". */
  statement: z.string(),
  /** The edge cases the server must refuse or keep true, verbatim. */
  checks: z.array(z.string()),
  /** Operations it is about. */
  operations: z.array(z.string()),
  /**
   * Operations refused (501) until their rule file covers it: the requirement is critical, the
   * request's own inputs can break it, and nothing Go Ship generates is known to enforce it.
   */
  required: z.array(z.string()),
});
export type SpecRequirement = z.infer<typeof SpecRequirementSchema>;
