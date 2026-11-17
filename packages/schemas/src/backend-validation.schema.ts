import { z } from 'zod';

/**
 * Result of one deterministic check of a Backend Contract (Phase 2, §6).
 * ok = passed · autofix = Go Ship fixed it (mechanical) · judgment = the user decides ·
 * failed = must be fixed before prompts are made.
 */
export const ValidationFindingSchema = z.object({
  /** Pass number 1–12 from the plan. */
  pass: z.number().int().min(1).max(12),
  code: z.string(),
  status: z.enum(['ok', 'autofix', 'judgment', 'failed']),
  message: z.string(),
  /** Entity, operation, invariant or rule the finding is about. */
  subject: z.string().default(''),
});
export type ValidationFinding = z.infer<typeof ValidationFindingSchema>;
