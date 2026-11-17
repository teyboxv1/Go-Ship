import { z } from 'zod';

/* What the AI coding tool must know to build it right the first time (Step B). */

export const SpecFieldSchema = z.object({
  name: z.string().min(1),
  /** Plain type for a TypeScript model: string, number, boolean, date, enum(a|b|c), Entity id, list of … */
  type: z.string().min(1),
  notes: z.string(),
});

export const SpecEntitySchema = z.object({
  name: z.string().min(1),
  description: z.string(),
  fields: z.array(SpecFieldSchema).min(1),
  relations: z.array(z.string()),
  /** How many mock records to seed. */
  sampleCount: z.number().int().min(0).max(200),
  /** 2–4 short example records, written the way they appear in the app (both languages when bilingual). */
  sampleExamples: z.array(z.string()),
});
export type SpecEntity = z.infer<typeof SpecEntitySchema>;

export const SpecRoleSchema = z.object({
  name: z.string().min(1),
  description: z.string(),
  can: z.array(z.string()),
  cannot: z.array(z.string()),
});
export type SpecRole = z.infer<typeof SpecRoleSchema>;

export const SpecScreenSchema = z.object({
  name: z.string().min(1),
  route: z.string().regex(/^\//, 'Routes start with /'),
  roles: z.array(z.string()),
  /** Journey roles (as named in the Blueprint) whose steps happen on this screen. */
  journeys: z.array(z.string()),
  purpose: z.string(),
  /** Sections / components from top to bottom. */
  sections: z.array(z.string()),
  /** Entities (and which fields) shown. */
  shows: z.array(z.string()),
  actions: z.array(z.object({ label: z.string(), result: z.string() })),
  emptyState: z.string(),
  errorState: z.string(),
});
export type SpecScreen = z.infer<typeof SpecScreenSchema>;

/** A business rule as Given / When / Then — its "then" is a testable acceptance check. */
export const SpecRuleSchema = z.object({
  id: z.string().regex(/^R\d+$/, 'Rule ids look like R1, R2'),
  feature: z.string(),
  given: z.string(),
  when: z.string(),
  then: z.string(),
  edgeCases: z.array(z.string()),
  /** user = stated by the user; default = Go Ship's sensible default (shown as such). */
  source: z.enum(['user', 'default']),
  /** Screen names where the rule applies. */
  screens: z.array(z.string()),
});
export type SpecRule = z.infer<typeof SpecRuleSchema>;

/**
 * The base folder structure tailored to this project: which feature folders to create (and the
 * screens each owns), plus at most a few extra folders the project truly needs (e.g. `src/i18n`).
 */
export const SpecStructureSchema = z.object({
  features: z.array(
    z.object({ folder: z.string().min(1), purpose: z.string(), screens: z.array(z.string()) }),
  ),
  extraFolders: z.array(z.object({ path: z.string().min(1), purpose: z.string() })),
});
export type SpecStructure = z.infer<typeof SpecStructureSchema>;

/** AI output (validated). */
export const BuildSpecContentSchema = z.object({
  entities: z.array(SpecEntitySchema),
  roles: z.array(SpecRoleSchema),
  screens: z.array(SpecScreenSchema),
  rules: z.array(SpecRuleSchema),
  /** Missing on specs made before folder tailoring; then the Blueprint sections are used. */
  structure: SpecStructureSchema.optional(),
});
export type BuildSpecContent = z.infer<typeof BuildSpecContentSchema>;

/** Stored spec: generated from one Blueprint version + the build decisions at that time. */
export const BuildSpecSchema = BuildSpecContentSchema.extend({
  projectId: z.string(),
  /** Changes when the Blueprint or decisions change → the spec is regenerated. */
  basis: z.string(),
  createdAt: z.string(),
});
export type BuildSpec = z.infer<typeof BuildSpecSchema>;

/**
 * What the AI is asked to return: the same shape with no format rules (route prefix, rule ids,
 * counts). Small slips are fixed by core's `normalizeBuildSpec` instead of failing the whole step.
 */
export const BuildSpecAiOutputSchema = z
  .object({
    entities: z.array(
      SpecEntitySchema.extend({
        name: z.string(),
        fields: z.array(SpecFieldSchema.extend({ name: z.string(), type: z.string() })),
        sampleCount: z.number(),
      }),
    ),
    roles: z.array(SpecRoleSchema.extend({ name: z.string() })),
    screens: z.array(
      SpecScreenSchema.extend({
        name: z.string(),
        route: z.string(),
        /** The feature folder that owns this screen ('' for pure layout screens). */
        feature: z.string().optional(),
      }),
    ),
    rules: z.array(SpecRuleSchema.extend({ id: z.string() })),
    /*
     * The folder tailoring is asked for as flat strings on purpose: a nested `structure` object
     * made the schema too large for Claude's structured outputs ("compiled grammar is too large").
     * Keep additions here small and flat; a bigger addition needs its own AI call.
     */
    /** `folder: purpose`, one per feature folder. */
    features: z.array(z.string()),
    /** `src/path: purpose`, only folders the base structure lacks. */
    extraFolders: z.array(z.string()),
  })
  .partial({ features: true, extraFolders: true }); // without them: Blueprint sections are used
export type BuildSpecAiOutput = z.infer<typeof BuildSpecAiOutputSchema>;
