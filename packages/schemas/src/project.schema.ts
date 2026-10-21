import { z } from 'zod';
import { IdSchema } from './common.schema';

export const ProjectTypeSchema = z.enum([
  'landing-page',
  'web-app',
  'saas-dashboard',
  'other',
  'not-sure',
]);
export type ProjectType = z.infer<typeof ProjectTypeSchema>;

export const ExpertiseSchema = z.enum(['non-technical', 'semi-technical', 'vibe-coder']);
export type Expertise = z.infer<typeof ExpertiseSchema>;

export const IDEA_MIN_CHARS = 30;
export const IDEA_MAX_CHARS = 10_000;

/** What the user submits in Stage 1. Text fields are NOT trimmed inside — stored verbatim. */
export const ProjectInputSchema = z.object({
  name: z.string().trim().min(3, 'Name must be at least 3 characters').max(80),
  ideaText: z
    .string()
    .refine((s) => s.trim().length >= IDEA_MIN_CHARS, {
      message: `Describe your idea in at least ${IDEA_MIN_CHARS} characters`,
    })
    .refine((s) => s.length <= IDEA_MAX_CHARS, {
      message: `Idea is longer than ${IDEA_MAX_CHARS} characters — shorten it or split it`,
    }),
  projectType: ProjectTypeSchema,
  expertise: ExpertiseSchema,
  existingProject: z
    .object({
      hasExisting: z.boolean(),
      description: z.string().max(5_000).optional(),
    })
    .default({ hasExisting: false }),
  referenceUrls: z.array(z.url()).max(20).default([]),
  inspirationNotes: z.string().max(2_000).optional(),
  preferredTool: z.string().max(60).optional(),
});
export type ProjectInput = z.infer<typeof ProjectInputSchema>;
export type ProjectInputDraft = z.input<typeof ProjectInputSchema>;

export const ProjectStatusSchema = z.enum([
  'input',
  'extracted',
  'confirmed',
  'grilling',
  'tool-selected',
  'prompt-ready',
]);
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;

export const ProjectSchema = z.object({
  id: IdSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  status: ProjectStatusSchema,
  input: ProjectInputSchema,
  targetTool: z.string().optional(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const ProjectIdInputSchema = z.object({ projectId: IdSchema });
