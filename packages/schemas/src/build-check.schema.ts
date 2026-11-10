import { z } from 'zod';
import { IdSchema } from './common.schema';

/* ---------- What Go Ship reads from the user's project ---------- */

export const SnapshotFileSchema = z.object({
  /** Path relative to the project root, always with forward slashes. */
  path: z.string(),
  content: z.string(),
});
export type SnapshotFile = z.infer<typeof SnapshotFileSchema>;

/** A read-only, size-limited copy of the user's source files (no node_modules, builds or secrets). */
export const ProjectSnapshotSchema = z.object({
  files: z.array(SnapshotFileSchema),
  /** Dependencies from package.json (dependencies + devDependencies), if any. */
  dependencies: z.record(z.string(), z.string()),
  /** Files that existed but were not read (too big, binary, over the limit). */
  skipped: z.number().int(),
  truncated: z.boolean(),
});
export type ProjectSnapshot = z.infer<typeof ProjectSnapshotSchema>;

/* ---------- Results ---------- */

export const FindingCategorySchema = z.enum([
  'page',
  'journey',
  'feature',
  'state',
  'design',
  'rtl',
  'scope',
  'architecture',
  'responsive',
  'checklist',
]);
export type FindingCategory = z.infer<typeof FindingCategorySchema>;

export const SeveritySchema = z.enum(['blocker', 'major', 'minor']);
export type Severity = z.infer<typeof SeveritySchema>;

export const EvidenceSchema = z.object({
  path: z.string(),
  line: z.number().int().optional(),
  excerpt: z.string().optional(),
});
export type Evidence = z.infer<typeof EvidenceSchema>;

/** One problem found in the build, with the exact fix to ask the AI coding tool for. */
export const FindingSchema = z.object({
  id: z.string(),
  category: FindingCategorySchema,
  severity: SeveritySchema,
  title: z.string(),
  detail: z.string(),
  evidence: z.array(EvidenceSchema).default([]),
  fix: z.string(),
  /** static = Go Ship's own code scan; ai = AI review of the code. */
  source: z.enum(['static', 'ai']),
});
export type Finding = z.infer<typeof FindingSchema>;

/** A "Done when" check of the phase and whether the code shows it is met. */
export const ChecklistResultSchema = z.object({
  item: z.string(),
  status: z.enum(['pass', 'fail', 'unclear']),
  evidence: z.string().default(''),
  source: z.enum(['static', 'ai']),
});
export type ChecklistResult = z.infer<typeof ChecklistResultSchema>;

export const BuildCheckSchema = z.object({
  id: IdSchema,
  projectId: IdSchema,
  phase: z.number().int().min(1),
  phaseTitle: z.string(),
  totalPhases: z.number().int().min(1),
  createdAt: z.string(),
  stats: z.object({
    files: z.number().int(),
    skipped: z.number().int(),
    truncated: z.boolean(),
    routes: z.array(z.string()),
    framework: z.string(),
    aiReviewed: z.boolean(),
  }),
  checklist: z.array(ChecklistResultSchema),
  findings: z.array(FindingSchema),
  score: z.number().int().min(0).max(100),
  /** True when nothing blocking or major is left and no "Done when" check failed. */
  passed: z.boolean(),
  summary: z.string(),
  /** The prompt to paste into the AI coding tool: a fix pass, or the next phase when passed. */
  fixPrompt: z.string(),
});
export type BuildCheck = z.infer<typeof BuildCheckSchema>;

export const CheckBuildInputSchema = z.object({
  projectId: IdSchema,
  /** Absolute path of the project folder on this computer (the MCP server reads it locally). */
  projectRoot: z.string().trim().min(1, 'Give the path of your project folder'),
  /** Which build phase to check (1-based). Default: the first phase not passed yet. */
  phase: z.number().int().min(1).optional(),
});
export type CheckBuildInput = z.infer<typeof CheckBuildInputSchema>;
