import { z } from 'zod';
import {
  AiQuestionSchema,
  BlueprintSectionSchema,
  ExpertiseSchema,
  ExtractedItemSchema,
  ExtractionSchema,
  UserProjectTypeSchema,
} from '@go-ship/schemas';

export const InterpretOutputSchema = z.object({
  add: z.array(z.object({ section: BlueprintSectionSchema, item: ExtractedItemSchema })),
  conflicts: z.array(z.string()),
});

export const TailorOutputSchema = z.object({
  text: z.string().min(1),
  recommended: z.object({ value: z.string().min(1), reason: z.string() }),
});

export const AnalyzeOutputSchema = z.object({
  acknowledgment: z.string().min(1),
  projectName: z.string().min(1),
  suggestedProjectType: UserProjectTypeSchema,
  expertise: ExpertiseSchema,
  extraction: ExtractionSchema,
  conflicts: z.array(z.string()),
});

export const GrillRoundOutputSchema = z.object({
  questions: z.array(AiQuestionSchema),
  done: z.boolean(),
  understanding: z.string(),
});
