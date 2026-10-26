import { z } from 'zod';

export const PromptCoverageSchema = z.object({
  totalItems: z.number().int(),
  includedItems: z.number().int(),
  missingItemIds: z.array(z.string()),
});

export const GeneratedPromptSchema = z.object({
  projectId: z.string(),
  toolId: z.string(),
  blueprintVersion: z.number().int(),
  markdown: z.string(),
  coverage: PromptCoverageSchema,
  /** The same requirements split into build phases, one prompt each, with acceptance checks. */
  phases: z
    .array(
      z.object({
        title: z.string(),
        markdown: z.string(),
        /** One plain sentence: what this phase builds (shown to non-technical users). */
        summary: z.string().default(''),
      }),
    )
    .default([]),
  /** Requirements the spec could not cover (features without a rule, pages without a screen). */
  specGaps: z.array(z.string()).default([]),
  /** What to paste: one phase at a time (tool prefers phases, or the full prompt is too long) or the full prompt. */
  recommended: z.enum(['phases', 'full']).default('phases'),
  /** Length notes: what was trimmed to fit the tool's limit, or that it still does not fit. */
  warnings: z.array(z.string()).default([]),
  createdAt: z.string(),
});
export type GeneratedPrompt = z.infer<typeof GeneratedPromptSchema>;
