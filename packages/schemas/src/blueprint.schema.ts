import { z } from 'zod';
import { IdSchema, ItemStatusSchema, SourceSchema } from './common.schema';
import { JourneySchema, ModuleSchema } from './structure.schema';
import { CriticalTopicSchema } from './topics.schema';

export const PrioritySchema = z.enum(['must', 'should', 'could']);

/** `conflict` marks an open question raised by Grill Up's challenge step. */
export const ItemTagSchema = z.enum(['conflict']);

/** Blueprint list sections (all share the same item shape). */
export const BLUEPRINT_SECTIONS = [
  'goals',
  'targetUsers',
  'coreFeatures',
  'pages',
  'userFlows',
  'constraints',
  /** UI/UX direction: visual preferences, references, layout expectations (FR-09 D). */
  'uiDirection',
  'assumptions',
  'openQuestions',
] as const;
export const BlueprintSectionSchema = z.enum(BLUEPRINT_SECTIONS);
export type BlueprintSection = z.infer<typeof BlueprintSectionSchema>;

export const BlueprintItemSchema = z.object({
  id: IdSchema,
  text: z.string().min(1),
  source: SourceSchema,
  status: ItemStatusSchema,
  priority: PrioritySchema.optional(),
  tag: ItemTagSchema.optional(),
  /** Critical topic a conflict or open question belongs to (drives "Conflicting" status). */
  topic: CriticalTopicSchema.optional(),
  /** Which Grill Up answer created/changed this item (traceability). */
  answerId: z.string().optional(),
});
export type BlueprintItem = z.infer<typeof BlueprintItemSchema>;

const sectionShape = Object.fromEntries(
  BLUEPRINT_SECTIONS.map((s) => [s, z.array(BlueprintItemSchema).default([])]),
) as Record<BlueprintSection, z.ZodDefault<z.ZodArray<typeof BlueprintItemSchema>>>;

export const BlueprintSchema = z.object({
  projectId: IdSchema,
  version: z.number().int().min(1),
  summary: z.string(),
  ...sectionShape,
  /** AI-proposed, user-editable product areas (FR-07). */
  modules: z.array(ModuleSchema).default([]),
  /** AI-proposed, user-editable journeys (FR-08). */
  journeys: z.array(JourneySchema).default([]),
  /** Feature set the current structure was generated from; a change triggers regeneration. */
  structureBasis: z.string().default(''),
});
export type Blueprint = z.infer<typeof BlueprintSchema>;

/** Raw AI extraction output — no ids/status yet; core assigns those. */
export const ExtractedItemSchema = z.object({
  text: z.string().min(1),
  source: SourceSchema,
  priority: PrioritySchema.optional(),
  tag: ItemTagSchema.optional(),
  topic: CriticalTopicSchema.optional(),
});
export type ExtractedItem = z.infer<typeof ExtractedItemSchema>;

export const ExtractionSchema = z.object({
  summary: z.string(),
  goals: z.array(ExtractedItemSchema),
  targetUsers: z.array(ExtractedItemSchema),
  coreFeatures: z.array(ExtractedItemSchema),
  pages: z.array(ExtractedItemSchema),
  userFlows: z.array(ExtractedItemSchema),
  constraints: z.array(ExtractedItemSchema),
  uiDirection: z.array(ExtractedItemSchema).default([]),
  assumptions: z.array(ExtractedItemSchema),
  openQuestions: z.array(ExtractedItemSchema),
});
export type Extraction = z.infer<typeof ExtractionSchema>;

/** A set of changes to a Blueprint (from confirmation edits or Grill Up answers). */
export const BlueprintPatchSchema = z.object({
  summary: z.string().optional(),
  add: z
    .array(z.object({ section: BlueprintSectionSchema, item: ExtractedItemSchema }))
    .default([]),
  update: z
    .array(
      z.object({
        itemId: IdSchema,
        text: z.string().min(1).optional(),
        status: ItemStatusSchema.optional(),
        priority: PrioritySchema.optional(),
      }),
    )
    .default([]),
  remove: z.array(IdSchema).default([]),
});
export type BlueprintPatch = z.infer<typeof BlueprintPatchSchema>;
export type BlueprintPatchInput = z.input<typeof BlueprintPatchSchema>;

export const BlueprintDiffSchema = z.object({
  added: z.array(IdSchema),
  updated: z.array(IdSchema),
  removed: z.array(IdSchema),
});
export type BlueprintDiff = z.infer<typeof BlueprintDiffSchema>;

export const CompletenessSchema = z.object({
  sections: z.record(z.string(), z.number().min(0).max(100)),
  overall: z.number().min(0).max(100),
});
export type Completeness = z.infer<typeof CompletenessSchema>;
