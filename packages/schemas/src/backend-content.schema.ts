import { z } from 'zod';
import { CapabilityKeySchema } from './backend-capability.schema';

/* Phase 2 content (data, not code): security controls, backend phase templates, agent skills. */

export const BackendPhaseIdSchema = z.enum([
  'data',
  'operations',
  'flows',
  'hardening',
  'connect',
  'deploy',
]);
export type BackendPhaseId = z.infer<typeof BackendPhaseIdSchema>;

/** Applies when a capability is at least `min`; `always` = every backend. */
export const ControlWhenSchema = z.union([
  z.literal('always'),
  z.object({ capability: CapabilityKeySchema, min: z.enum(['low', 'high']) }),
]);

/**
 * One security or reliability control, referenced by ID to OWASP ASVS 5.0 chapters and the OWASP
 * API Security Top 10 (2023). We cite IDs only; the rule text is Go Ship's own short wording.
 */
export const BackendControlSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string(),
  asvs: z.array(z.string()),
  apiTop10: z.array(z.string()),
  when: z.array(ControlWhenSchema).min(1),
  phase: BackendPhaseIdSchema,
  /** Only for these stacks (default: every stack). */
  stacks: z.array(z.string()).optional(),
  rule: z.string(),
  /** How it is checked: a compiled test, a Build Check probe, or a manual step. */
  check: z.string(),
});
export type BackendControl = z.infer<typeof BackendControlSchema>;

/** A phase line; with `needs`, shown only when the app has one of these capabilities. */
export const PhaseLineSchema = z.union([
  z.string(),
  z.object({ text: z.string(), needs: z.array(CapabilityKeySchema).min(1) }),
]);
export type PhaseLine = z.infer<typeof PhaseLineSchema>;

export const BackendPhaseTemplateSchema = z.object({
  id: BackendPhaseIdSchema,
  title: z.string(),
  summary: z.string(),
  /** Steps; `{migration}`, `{tests}`, `{doc}`, `{openapi}` are filled with file paths. */
  steps: z.array(PhaseLineSchema).min(1),
  done: z.array(PhaseLineSchema).min(1),
  /** Included only when one of these capabilities is not `none` (empty = always). */
  needs: z.array(CapabilityKeySchema).default([]),
  /** The user may skip it (deploy): the backend works without it. */
  optional: z.boolean().default(false),
});
export type BackendPhaseTemplate = z.infer<typeof BackendPhaseTemplateSchema>;

/** A small agent skill (Agent Skills format: SKILL.md with name + description front matter). */
export const BackendSkillSchema = z.object({
  name: z.string().regex(/^[a-z0-9-]+$/),
  description: z.string(),
  body: z.array(z.string()).min(1),
});
export type BackendSkill = z.infer<typeof BackendSkillSchema>;

/** Plain sentences (one language) for the stack choice, and the stack names shown to users. */
const StackReasonsSchema = z.object({
  noServer: z.string(),
  builtin: z.string(),
  preference: z.string(),
  preferenceNotHosted: z.string(),
  existing: z.string(),
  phpHosting: z.string(),
  complex: z.string(),
  simple: z.string(),
  variantNext: z.string(),
  variantHono: z.string(),
  notReady: z.string(),
  labels: z.object({
    supabase: z.string(),
    typescript: z.string(),
    laravel: z.string(),
    builtin: z.string(),
    none: z.string(),
  }),
});
export type StackReasons = z.infer<typeof StackReasonsSchema>;

/**
 * How Go Ship picks the backend stack (ADR 003), as data: words that name a stack, PHP hosting
 * words, what makes an app "complex" (any group whose conditions all hold), and the plain
 * sentences shown to the user. Placeholders: {tool} {stack} {fallback} {why}.
 */
export const StackRulesSchema = z.object({
  signals: z.object({
    laravel: z.array(z.string()),
    typescript: z.array(z.string()),
    supabase: z.array(z.string()),
  }),
  phpHosting: z.array(z.string()),
  complex: z.array(
    z.object({
      all: z
        .array(z.object({ capability: CapabilityKeySchema, min: z.enum(['low', 'high']) }))
        .min(1),
      why: z.object({ en: z.string(), ar: z.string() }),
    }),
  ),
  reasons: z.object({ en: StackReasonsSchema, ar: StackReasonsSchema }),
});
export type StackRules = z.infer<typeof StackRulesSchema>;

export const BackendContentSchema = z.object({
  controls: z.array(BackendControlSchema),
  /** Phase templates per stack. */
  phases: z.object({
    supabase: z.array(BackendPhaseTemplateSchema),
    typescript: z.array(BackendPhaseTemplateSchema),
    laravel: z.array(BackendPhaseTemplateSchema),
  }),
  /** Agent skills per stack. */
  skills: z.object({
    supabase: z.array(BackendSkillSchema),
    typescript: z.array(BackendSkillSchema),
    laravel: z.array(BackendSkillSchema),
  }),
  /** Runtime templates copied into generated apps (packed by scripts/runtime/sync.ts). */
  runtime: z.object({
    typescript: z.array(z.object({ path: z.string(), content: z.string() })),
    laravel: z.array(z.object({ path: z.string(), content: z.string() })),
  }),
  stackRules: StackRulesSchema,
});
export type BackendContent = z.infer<typeof BackendContentSchema>;
