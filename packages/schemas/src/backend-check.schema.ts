import { z } from 'zod';
import { BackendPhaseIdSchema } from './backend-content.schema';
import { IdSchema } from './common.schema';
import { ApplicationEvidenceSchema } from './backend-evidence.schema';

/* Phase 2, B5: Build Check for backend phases. A test is "passed" only when its output was imported. */

/** Never `passed` for something that did not run: then it is `not_verified`. */
export const VerificationStatusSchema = z.enum([
  'passed',
  'failed',
  'warning',
  'not_applicable',
  'not_verified',
]);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

/** static = Go Ship read the code · imported = test output the user ran · manual = the user must try it. */
export const EvidenceKindSchema = z.enum(['static', 'imported', 'manual']);
export type EvidenceKind = z.infer<typeof EvidenceKindSchema>;

export const BackendCheckItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  /** The backend phase this check belongs to; later phases are `not_applicable`. */
  phase: BackendPhaseIdSchema,
  status: VerificationStatusSchema,
  evidence: EvidenceKindSchema,
  detail: z.string(),
  paths: z.array(z.string()).default([]),
  /** What to ask the coding tool when it is not passed. */
  fix: z.string().default(''),
});
export type BackendCheckItem = z.infer<typeof BackendCheckItemSchema>;

export const TestRunSchema = z.object({
  /** imported = the user pasted the output of `supabase test db`; none = nothing ran here. */
  source: z.enum(['imported', 'none']),
  format: z.enum(['tap', 'pg_prove', 'junit', 'vitest', 'pest', 'unknown']),
  total: z.number().int().min(0),
  passed: z.number().int().min(0),
  failed: z.number().int().min(0),
  /** The plan line (`1..N`) when present. */
  planned: z.number().int().nullable(),
  /** How many assertions Go Ship compiled; fewer passing than this means tests were removed. */
  expected: z.number().int().min(0),
  failures: z.array(z.string()),
});
export type TestRun = z.infer<typeof TestRunSchema>;

export const BackendCheckSchema = z.object({
  id: IdSchema,
  projectId: IdSchema,
  phase: z.number().int().min(1),
  phaseId: BackendPhaseIdSchema,
  phaseTitle: z.string(),
  totalPhases: z.number().int().min(1),
  /** Backend Contract revision checked against. */
  revision: z.number().int().min(1),
  createdAt: z.string(),
  items: z.array(BackendCheckItemSchema),
  tests: TestRunSchema,
  counts: z.record(VerificationStatusSchema, z.number().int()),
  /** No failed item and the tests ran and passed (when this phase needs them). */
  passed: z.boolean(),
  summary: z.string(),
  /** The fix prompt, or the next backend phase when this one passed. */
  fixPrompt: z.string(),
  /** C3-E: what the run shows per critical rule, and deployment readiness (absent on older checks). */
  evidence: ApplicationEvidenceSchema.optional(),
});
export type BackendCheck = z.infer<typeof BackendCheckSchema>;

export const CheckBackendInputSchema = z.object({
  projectId: IdSchema,
  /** Absolute path of the project folder on this computer (read-only). */
  projectRoot: z.string().trim().min(1, 'Give the path of your project folder'),
  /** Which backend phase to check (1-based). Default: the first one not passed yet. */
  phase: z.number().int().min(1).optional(),
  /** The full output of the stack's test command (`supabase test db`, Vitest, Pest or JUnit XML). */
  testOutput: z.string().max(400_000).optional(),
  /** The AI coding tool the user builds with (default: the project's saved tool). */
  toolId: z.string().optional(),
});
export type CheckBackendInput = z.infer<typeof CheckBackendInputSchema>;
