import { z } from 'zod';
import { IdSchema } from './common.schema';

export const FollowUpKindSchema = z.enum(['bug', 'change', 'feature']);
export type FollowUpKindValue = z.infer<typeof FollowUpKindSchema>;

/** One iteration after the first build: the user's words and the targeted prompt Go Ship wrote. */
export const FollowUpSchema = z.object({
  id: IdSchema,
  projectId: IdSchema,
  /** Verbatim — never edited. */
  feedback: z.string(),
  kind: FollowUpKindSchema,
  title: z.string(),
  prompt: z.string(),
  /** Blueprint feature item added for a new feature (keeps later prompts in sync). */
  featureItemId: z.string().nullable().default(null),
  createdAt: z.string(),
});
export type FollowUp = z.infer<typeof FollowUpSchema>;

export const FollowUpInputSchema = z.object({
  projectId: IdSchema,
  feedback: z.string().trim().min(1, 'Describe what should change').max(5_000),
  /** auto = let Go Ship decide. */
  kind: z.enum(['auto', 'bug', 'change', 'feature']).default('auto'),
  /** Add a new feature to the Product Blueprint so future prompts include it. */
  addToBlueprint: z.boolean().default(true),
});
