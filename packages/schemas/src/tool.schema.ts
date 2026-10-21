import { z } from 'zod';
import { ExpertiseSchema, ProjectTypeSchema } from './project.schema';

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
});
export type ToolProfile = z.infer<typeof ToolProfileSchema>;

export const ToolRecommendationSchema = z.object({
  toolId: z.string(),
  toolName: z.string(),
  reason: z.string(),
  alternatives: z.array(z.object({ toolId: z.string(), toolName: z.string(), reason: z.string() })),
});
export type ToolRecommendation = z.infer<typeof ToolRecommendationSchema>;
