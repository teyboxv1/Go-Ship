import { z } from 'zod';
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
  /** Higher = asked earlier. */
  priority: z.number().int().min(1).max(10),
});
export type QuestionTemplate = z.infer<typeof QuestionTemplateSchema>;
export type QuestionTemplateInput = z.input<typeof QuestionTemplateSchema>;

/** A question as presented to the user. */
export const QuestionSchema = z.object({
  id: IdSchema,
  section: CoverageSectionSchema,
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
  section: CoverageSectionSchema,
  questionText: z.string(),
  value: z.string(),
  skipped: z.boolean(),
  createdAt: z.string(),
});
export type Answer = z.infer<typeof AnswerSchema>;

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
