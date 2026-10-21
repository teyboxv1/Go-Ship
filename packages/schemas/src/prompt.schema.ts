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
  createdAt: z.string(),
});
export type GeneratedPrompt = z.infer<typeof GeneratedPromptSchema>;
