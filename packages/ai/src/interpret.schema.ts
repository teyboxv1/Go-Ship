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
  /** Existing items this answer makes more specific: same id, merged text. */
  refine: z.array(z.object({ itemId: z.string().min(1), text: z.string().min(1) })),
  conflicts: z.array(z.string()),
});

/** One AI-written optional Tech Grill question (topic must be one of the candidates). */
export const TechQuestionOutputSchema = z.object({
  topic: z.string().min(1),
  title: z.string().min(1),
  text: z.string().min(1),
  whyAsking: z.string(),
  answerType: z.enum(['single', 'multi', 'text']),
  options: z.array(z.object({ value: z.string().min(1), label: z.string().min(1) })),
  recommended: z.string().nullable(),
});

export const ReviewBuildOutputSchema = z.object({
  checklist: z.array(
    z.object({
      item: z.string(),
      status: z.enum(['pass', 'fail', 'unclear']),
      evidence: z.string(),
    }),
  ),
  findings: z.array(
    z.object({
      category: z.enum([
        'page',
        'journey',
        'feature',
        'state',
        'design',
        'rtl',
        'scope',
        'checklist',
      ]),
      severity: z.enum(['blocker', 'major', 'minor']),
      title: z.string(),
      detail: z.string(),
      path: z.string(),
      fix: z.string(),
    }),
  ),
});

export const FollowUpOutputSchema = z.object({
  kind: z.enum(['bug', 'change', 'feature']),
  title: z.string().min(1),
  prompt: z.string().min(1),
  addsFeature: z.string().nullable(),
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
