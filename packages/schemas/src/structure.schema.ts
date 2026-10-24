import { z } from 'zod';
import { IdSchema, ItemStatusSchema, SourceSchema } from './common.schema';

/** A product area (module / section) grouping related core features (FR-07). */
export const ModuleSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  source: SourceSchema,
  status: ItemStatusSchema,
  /** Ids of `coreFeatures` items that belong to this module. */
  featureIds: z.array(IdSchema).default([]),
});
export type Module = z.infer<typeof ModuleSchema>;

export const JourneyStepSchema = z.object({
  id: IdSchema,
  label: z.string().min(1),
  source: SourceSchema,
  status: ItemStatusSchema,
});
export type JourneyStep = z.infer<typeof JourneyStepSchema>;

/** One user journey; separate journeys per role when workflows differ (FR-08). */
export const JourneySchema = z.object({
  id: IdSchema,
  role: z.string().min(1),
  source: SourceSchema,
  /** `confirmed` once the user accepts or edits it — then regeneration never replaces it. */
  status: ItemStatusSchema,
  steps: z.array(JourneyStepSchema),
});
export type Journey = z.infer<typeof JourneySchema>;

/** AI proposal for modules and journeys (no ids yet; core assigns them). */
export const StructureProposalSchema = z.object({
  modules: z.array(z.object({ name: z.string().min(1), featureIds: z.array(z.string()) })),
  journeys: z.array(z.object({ role: z.string().min(1), steps: z.array(z.string().min(1)) })),
});
export type StructureProposal = z.infer<typeof StructureProposalSchema>;

/** Direct edits to modules and journeys from the Live Blueprint (FR-10). */
export const StructureOpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('module.add'), name: z.string().trim().min(1).max(80) }),
  z.object({
    op: z.literal('module.rename'),
    moduleId: IdSchema,
    name: z.string().trim().min(1).max(80),
  }),
  z.object({ op: z.literal('module.remove'), moduleId: IdSchema }),
  z.object({ op: z.literal('module.confirm'), moduleId: IdSchema }),
  z.object({ op: z.literal('module.confirmAll') }),
  z.object({ op: z.literal('module.move'), moduleId: IdSchema, delta: z.number().int() }),
  z.object({
    op: z.literal('feature.assign'),
    featureId: IdSchema,
    /** null = not in any module. */
    moduleId: IdSchema.nullable(),
  }),
  z.object({ op: z.literal('journey.add'), role: z.string().trim().min(1).max(60) }),
  z.object({ op: z.literal('journey.remove'), journeyId: IdSchema }),
  z.object({ op: z.literal('journey.confirm'), journeyId: IdSchema }),
  z.object({
    op: z.literal('step.add'),
    journeyId: IdSchema,
    label: z.string().trim().min(1).max(80),
    /** Insert after this step; omitted = at the end. */
    afterStepId: IdSchema.optional(),
  }),
  z.object({
    op: z.literal('step.edit'),
    journeyId: IdSchema,
    stepId: IdSchema,
    label: z.string().trim().min(1).max(80),
  }),
  z.object({ op: z.literal('step.remove'), journeyId: IdSchema, stepId: IdSchema }),
  z.object({
    op: z.literal('step.move'),
    journeyId: IdSchema,
    stepId: IdSchema,
    delta: z.number().int(),
  }),
]);
export type StructureOp = z.infer<typeof StructureOpSchema>;
