import { z } from 'zod';
import { IdSchema } from './common.schema';
import { ExpertiseSchema } from './project.schema';

/** The five mandatory Tech Grill questions (FR-01/02), asked in this order. */
export const MANDATORY_TECH = ['maturity', 'scale', 'budget', 'tool', 'preferences'] as const;
export const MandatoryTechSchema = z.enum(MANDATORY_TECH);
export type MandatoryTech = z.infer<typeof MandatoryTechSchema>;

/** Option values (stable keys; labels come from content per language and detail level). */
export const TECH_OPTIONS = {
  maturity: ['prototype', 'mvp', 'production', 'not-sure'],
  scale: ['lt100', '100-1k', '1k-10k', 'gt10k', 'not-sure'],
  budget: ['free', 'lt50', '50-200', 'gt200', 'flexible'],
  tool: ['lovable', 'replit', 'base44', 'codex', 'claude-code', 'other', 'recommend'],
  preferences: ['recommend', 'preferred', 'existing'],
} as const satisfies Record<MandatoryTech, readonly string[]>;

/** Optional dynamic question topics (FR-03). */
export const DYNAMIC_TECH = [
  'data',
  'auth',
  'payments',
  'integrations',
  'realtime',
  'security',
  'hosting',
  'devices',
  'existing',
  'ownership',
  'framework',
  'testing',
] as const;
export const DynamicTechSchema = z.enum(DYNAMIC_TECH);
export type DynamicTech = z.infer<typeof DynamicTechSchema>;

export const TechOptionSchema = z.object({ value: z.string().min(1), label: z.string().min(1) });
export type TechOption = z.infer<typeof TechOptionSchema>;

/** A Tech Grill question as presented (one at a time — 5.1). */
export const TechQuestionSchema = z.object({
  id: IdSchema,
  kind: z.enum(['mandatory', 'dynamic']),
  topic: z.string(),
  title: z.string(),
  text: z.string(),
  whyAsking: z.string(),
  answerType: z.enum(['single', 'multi', 'text']),
  options: z.array(TechOptionSchema),
  /** Free-text "Other" / extra detail allowed. */
  allowOther: z.boolean(),
  /** Value already known from earlier modules (user confirms or changes it — FR-01). */
  prefill: z.object({ value: z.string(), reason: z.string() }).nullable(),
  recommended: z.object({ value: z.string(), reason: z.string() }).nullable(),
});
export type TechQuestion = z.infer<typeof TechQuestionSchema>;

export const TechAnswerSchema = z.object({
  questionId: IdSchema,
  kind: z.enum(['mandatory', 'dynamic']),
  topic: z.string(),
  questionText: z.string(),
  /** Option value(s) (newline-separated for multi) or free text. */
  value: z.string(),
  /** Extra free text (preferred technologies, codebase description, "Other"). */
  detail: z.string().default(''),
  skipped: z.boolean(),
  answeredAt: z.string(),
});
export type TechAnswer = z.infer<typeof TechAnswerSchema>;

export const TECH_AREAS = [
  'tool',
  'frontend',
  'ui',
  'architecture',
  'data',
  'backend',
  'hosting',
  'auth',
  'integrations',
  'scalability',
] as const;
export const TechAreaSchema = z.enum(TECH_AREAS);
export type TechArea = z.infer<typeof TechAreaSchema>;

/** One recommendation line (FR-08). `scope` separates what the frontend prompt builds now from later. */
export const TechDecisionSchema = z.object({
  area: TechAreaSchema,
  choice: z.string().min(1),
  reason: z.string(),
  scope: z.enum(['now', 'future']),
  source: z.enum(['recommended', 'user']),
  warning: z.string().optional(),
});
export type TechDecision = z.infer<typeof TechDecisionSchema>;

/** Persisted Tech Grill state = the Technical Blueprint (spec §10). */
export const TechStateSchema = z.object({
  projectId: IdSchema,
  version: z.number().int().min(1),
  /** Question wording level; defaults to the user's expertise, changeable manually (FR-04). */
  detailLevel: ExpertiseSchema,
  answers: z.array(TechAnswerSchema).default([]),
  /** The open dynamic question, kept stable until answered or skipped. */
  pending: TechQuestionSchema.nullable().default(null),
  /** User chose "Continue with Recommendations" (or nothing was left to ask). */
  dynamicDone: z.boolean().default(false),
  decisions: z.array(TechDecisionSchema).default([]),
  /** Labelled assumptions Go Ship made where information was missing (BR-07). */
  assumptions: z.array(z.string()).default([]),
  /** Skipped topics worth revisiting. */
  unresolved: z.array(z.string()).default([]),
  confirmed: z.boolean().default(false),
});
export type TechState = z.infer<typeof TechStateSchema>;

export const TechPhaseSchema = z.enum(['mandatory', 'dynamic', 'review', 'confirmed']);
export type TechPhase = z.infer<typeof TechPhaseSchema>;

/* ---------- Inputs ---------- */

export const TechAnswerInputSchema = z.object({
  projectId: IdSchema,
  questionId: IdSchema,
  value: z.string().max(2_000).default(''),
  detail: z.string().max(2_000).default(''),
  /** Dynamic questions only. */
  skip: z.boolean().default(false),
});

export const TechDetailInputSchema = z.object({
  projectId: IdSchema,
  detailLevel: ExpertiseSchema,
});

export const TechCustomizeInputSchema = z.object({
  projectId: IdSchema,
  area: TechAreaSchema,
  choice: z.string().trim().min(1).max(200),
});
