import { z } from 'zod';
import { IdSchema } from './common.schema';

/** The six steps a project goes through, in order. */
export const STEP_IDS = ['idea', 'grill', 'tech', 'design', 'prompt', 'build'] as const;
export const StepIdSchema = z.enum(STEP_IDS);
export type StepId = z.infer<typeof StepIdSchema>;

/** done = finished · current = the step to work on now · open = can be visited · locked = not yet. */
export const StepStatusSchema = z.enum(['done', 'current', 'open', 'locked']);
export type StepStatus = z.infer<typeof StepStatusSchema>;

export const ProjectStepSchema = z.object({
  id: StepIdSchema,
  status: StepStatusSchema,
  /** Short fact for the project home, e.g. "12 answers", "3 of 5 phases done". Empty when nothing to say. */
  detail: z.string(),
});
export type ProjectStep = z.infer<typeof ProjectStepSchema>;

export const ProjectProgressSchema = z.object({
  projectId: IdSchema,
  projectName: z.string(),
  /** The AI coding tool chosen in the Tech step (null until then). */
  toolName: z.string().nullable(),
  steps: z.array(ProjectStepSchema),
  /** The step the user should go to next. */
  next: StepIdSchema,
  /** Grill Up answers given so far. */
  answers: z.number().int(),
  /** The user picked a design (otherwise the recommended one is used). */
  designChosen: z.boolean(),
  /** Build phases: total, and which ones are finished (marked done or passed a build check). */
  phases: z.object({ total: z.number().int(), done: z.array(z.number().int()) }),
});
export type ProjectProgress = z.infer<typeof ProjectProgressSchema>;

/** The user ticks a build phase as done (or unticks it). Phases are numbered from 1. */
export const MarkPhaseInputSchema = z.object({
  projectId: IdSchema,
  phase: z.number().int().min(1).max(20),
  done: z.boolean(),
});
export type MarkPhaseInput = z.infer<typeof MarkPhaseInputSchema>;

/** Download the project's prompts: all of them as a ZIP, or one build phase as a .md file. */
export const PromptDownloadInputSchema = z.object({
  projectId: IdSchema,
  phase: z.coerce.number().int().positive().optional(),
});
export type PromptDownloadInput = z.infer<typeof PromptDownloadInputSchema>;
