import { z } from 'zod';
import { ExpertiseSchema, ProjectTypeSchema } from './project.schema';

/**
 * Where a generated backend lives (ADR 003): Supabase, a TypeScript API, Laravel, or the tool's
 * own database (`builtin`: Base44). All on Postgres. A stored legacy `own-api` reads as `typescript`.
 */
export const BackendTargetSchema = z.preprocess(
  (v) => (v === 'own-api' ? 'typescript' : v),
  z.enum(['supabase', 'typescript', 'laravel', 'builtin']),
);
export type BackendTarget = z.infer<typeof BackendTargetSchema>;

/** What the tool can host for a generated backend. Re-verify on each release (`verifiedAt`). */
export const ToolBackendSchema = z.object({
  targets: z.array(BackendTargetSchema).min(1),
  /** The tool can create and apply SQL migration files. */
  migrations: z.boolean(),
  /** Server-side functions for webhooks and secrets (Supabase edge functions or API routes). */
  serverFunctions: z.boolean(),
  /** The tool (or the user's terminal next to it) can run the generated tests. */
  runsTests: z.boolean(),
  notes: z.array(z.string()).default([]),
  /** ISO date when these facts were last checked. */
  verifiedAt: z.string(),
});
export type ToolBackend = z.infer<typeof ToolBackendSchema>;

export const ToolProfileSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(['app-builder', 'ide-agent', 'cli-agent']),
  bestFor: z.array(ProjectTypeSchema),
  expertise: z.array(ExpertiseSchema),
  ownsCode: z.boolean(),
  preferredStack: z.string(),
  promptStyle: z.object({
    phased: z.boolean(),
    maxChars: z.number().int().positive(),
    notes: z.array(z.string()),
  }),
  /** Backend capabilities (Phase 2); missing = treated as no backend support. */
  backend: ToolBackendSchema.optional(),
});
export type ToolProfile = z.infer<typeof ToolProfileSchema>;

export const ToolRecommendationSchema = z.object({
  toolId: z.string(),
  toolName: z.string(),
  reason: z.string(),
  alternatives: z.array(z.object({ toolId: z.string(), toolName: z.string(), reason: z.string() })),
});
export type ToolRecommendation = z.infer<typeof ToolRecommendationSchema>;
