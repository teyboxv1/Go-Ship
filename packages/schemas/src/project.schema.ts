import { z } from 'zod';
import { IdSchema } from './common.schema';

/** `website` / `web-application` are the two choices shown to users (Module 01); the rest are kept for older projects. */
export const ProjectTypeSchema = z.enum([
  'website',
  'web-application',
  'landing-page',
  'web-app',
  'saas-dashboard',
  'other',
  'not-sure',
]);
export const UserProjectTypeSchema = z.enum(['website', 'web-application']);
export type UserProjectType = z.infer<typeof UserProjectTypeSchema>;

export const LanguageSchema = z.enum(['en', 'ar']);
export type Language = z.infer<typeof LanguageSchema>;
export type ProjectType = z.infer<typeof ProjectTypeSchema>;

export const ExpertiseSchema = z.enum(['non-technical', 'semi-technical', 'vibe-coder']);
export type Expertise = z.infer<typeof ExpertiseSchema>;

/** Incomplete ideas are welcome (BR-02): any non-empty text is accepted. */
export const IDEA_MIN_CHARS = 1;
export const IDEA_MAX_CHARS = 10_000;

/** What the user submits in Stage 1. Text fields are NOT trimmed inside — stored verbatim. */
export const ProjectInputSchema = z.object({
  name: z.string().trim().min(1, 'Give the project a name').max(80),
  ideaText: z
    .string()
    .refine((s) => s.trim().length >= IDEA_MIN_CHARS, {
      message: 'Describe your idea',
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
  /** Grill Up: core product Blueprint ready (critical discovery done). */
  'grilled',
  /** User chose "Continue to Tech Stack" (Module 03). */
  'tech-stack',
  'tool-selected',
  'prompt-ready',
]);
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;

export const ProjectSchema = z.object({
  id: IdSchema,
  ownerId: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
  status: ProjectStatusSchema,
  input: ProjectInputSchema,
  language: LanguageSchema.default('en'),
  /** Who chose the project type: the user's explicit choice always wins over an AI suggestion. */
  projectTypeSource: z.enum(['user', 'ai', 'default']).default('default'),
  targetTool: z.string().optional(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const ProjectIdInputSchema = z.object({ projectId: IdSchema });
