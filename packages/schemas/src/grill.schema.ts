import { z } from 'zod';
import { BlueprintSectionSchema } from './blueprint.schema';
import { IdSchema } from './common.schema';
import { ExpertiseSchema, ProjectTypeSchema } from './project.schema';

/** Coverage sections = the sections of the final frontend prompt. */
export const COVERAGE_SECTIONS = [
  'pages-structure',
  'navigation-journeys',
  'ui-ux-direction',
  'components',
  'interactions-rules',
  'forms-validation',
  'ui-states',
  'responsiveness',
  'mock-data',
  'code-organization',
] as const;
export const CoverageSectionSchema = z.enum(COVERAGE_SECTIONS);
export type CoverageSection = z.infer<typeof CoverageSectionSchema>;

export const AnswerTypeSchema = z.enum(['single', 'multi', 'text', 'yes_no']);

/** A question template from the content bank. */
export const QuestionTemplateSchema = z.object({
  id: IdSchema,
  section: CoverageSectionSchema,
  projectTypes: z.array(ProjectTypeSchema).min(1),
  /** Text per expertise level; `default` is required. */
  text: z.object({ default: z.string() }).catchall(z.string()),
  whyAsking: z.string(),
  answerType: AnswerTypeSchema,
  options: z.array(z.string()).default([]),
  recommended: z.object({ value: z.string(), reason: z.string() }),
  dependsOn: z.array(IdSchema).default([]),
  /** Blueprint section the answer feeds; null = the answer is kept as a prompt instruction only. */
  mapsTo: BlueprintSectionSchema.nullable().default(null),
  /** If this Blueprint section already has `min` confirmed items, ask the user to confirm instead of asking cold. */
  knownFrom: z.object({ section: BlueprintSectionSchema, min: z.number().int().min(1) }).optional(),
  /** Higher = asked earlier. */
  priority: z.number().int().min(1).max(10),
});
export type QuestionTemplate = z.infer<typeof QuestionTemplateSchema>;
export type QuestionTemplateInput = z.input<typeof QuestionTemplateSchema>;

/** bank = coverage question; confirm = check an AI assumption; challenge = resolve a conflict; followup = answer an open question from the idea. */
export const QuestionKindSchema = z.enum(['bank', 'confirm', 'challenge', 'followup']);
export type QuestionKind = z.infer<typeof QuestionKindSchema>;

/** A question as presented to the user. */
export const QuestionSchema = z.object({
  id: IdSchema,
  kind: QuestionKindSchema,
  section: CoverageSectionSchema.nullable(),
  /** Blueprint item this question is about (confirm/challenge). */
  itemId: IdSchema.optional(),
  /** True when the Blueprint already answers it — user just confirms or adjusts. */
  prefilled: z.boolean(),
  text: z.string(),
  whyAsking: z.string(),
  answerType: AnswerTypeSchema,
  options: z.array(z.string()),
  recommended: z.object({ value: z.string(), reason: z.string() }),
});
export type Question = z.infer<typeof QuestionSchema>;

export const AnswerInputSchema = z.object({
  projectId: IdSchema,
  questionId: IdSchema,
  /** Verbatim answer. Use `skip: true` for "not sure" — it becomes an open item. */
  value: z.string().max(5_000).default(''),
  skip: z.boolean().default(false),
});
export type AnswerInput = z.infer<typeof AnswerInputSchema>;

export const AnswerSchema = z.object({
  id: IdSchema,
  projectId: IdSchema,
  questionId: IdSchema,
  kind: QuestionKindSchema,
  section: CoverageSectionSchema.nullable(),
  questionText: z.string(),
  value: z.string(),
  skipped: z.boolean(),
  createdAt: z.string(),
});
export type Answer = z.infer<typeof AnswerSchema>;

export const NextQuestionInputSchema = z.object({
  projectId: IdSchema,
  /** Keep asking remaining bank questions after coverage is sufficient. */
  deeper: z.boolean().default(false),
});

export const EditAnswerInputSchema = z.object({
  projectId: IdSchema,
  answerId: IdSchema,
  value: z.string().max(5_000).default(''),
  skip: z.boolean().default(false),
});
export type EditAnswerInput = z.infer<typeof EditAnswerInputSchema>;

export const CoverageStateSchema = z.object({
  sections: z.record(
    z.string(),
    z.object({ answered: z.number(), required: z.number(), sufficient: z.boolean() }),
  ),
  percent: z.number().min(0).max(100),
  done: z.boolean(),
});
export type CoverageState = z.infer<typeof CoverageStateSchema>;

export const GrillContextSchema = z.object({
  projectType: ProjectTypeSchema,
  expertise: ExpertiseSchema,
});
export type GrillContext = z.infer<typeof GrillContextSchema>;
