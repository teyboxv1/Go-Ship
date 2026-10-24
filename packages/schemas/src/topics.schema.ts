import { z } from 'zod';

/**
 * The five critical product topics Grill Up must cover (FR-02).
 * Coverage topics, not five fixed questions. User Journey is generated, not asked (BR-08).
 */
export const CRITICAL_TOPICS = [
  'purpose',
  'targetUsers',
  'coreFeatures',
  'modules',
  'uiDirection',
] as const;
export const CriticalTopicSchema = z.enum(CRITICAL_TOPICS);
export type CriticalTopic = z.infer<typeof CriticalTopicSchema>;

export const TopicStatusSchema = z.enum(['covered', 'partial', 'missing', 'conflicting']);
export type TopicStatus = z.infer<typeof TopicStatusSchema>;

export const TopicStateSchema = z.object({
  status: TopicStatusSchema,
  confirmed: z.number().int(),
  proposed: z.number().int(),
});
export type TopicState = z.infer<typeof TopicStateSchema>;

export type TopicMap = Record<CriticalTopic, TopicState>;

/** Why the core Blueprint is not ready yet (FR-11). */
export const ReadinessBlockerSchema = z.enum(['topics', 'journey', 'conflicts']);
export type ReadinessBlocker = z.infer<typeof ReadinessBlockerSchema>;

export const ReadinessSchema = z.object({
  /** All five topics covered. */
  coreCovered: z.boolean(),
  /** Core covered, a journey exists and no critical gap remains → "Core Product Blueprint Ready". */
  ready: z.boolean(),
  blockers: z.array(ReadinessBlockerSchema),
});
export type Readiness = z.infer<typeof ReadinessSchema>;

/** Grill Up phase: critical discovery → core ready → optional advanced discovery. */
export const GrillPhaseSchema = z.enum(['critical', 'ready', 'advanced']);
export type GrillPhase = z.infer<typeof GrillPhaseSchema>;
