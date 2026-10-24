import {
  CRITICAL_TOPICS,
  type Blueprint,
  type BlueprintItem,
  type CriticalTopic,
  type Readiness,
  type ReadinessBlocker,
  type TopicMap,
  type TopicState,
} from '@go-ship/schemas';

/** Blueprint list each item-based topic reads from. `modules` reads the structure instead. */
export const TOPIC_SECTION = {
  purpose: 'goals',
  targetUsers: 'targetUsers',
  coreFeatures: 'coreFeatures',
  uiDirection: 'uiDirection',
} as const satisfies Partial<Record<CriticalTopic, keyof Blueprint>>;

/** Order in which critical topics are discovered (purpose → users → features → structure → look). */
export const TOPIC_ORDER: readonly CriticalTopic[] = CRITICAL_TOPICS;

const live = <T extends { status: string }>(xs: T[]) => xs.filter((x) => x.status !== 'rejected');

const openConflicts = (bp: Blueprint): BlueprintItem[] =>
  bp.openQuestions.filter((i) => i.tag === 'conflict' && i.status === 'unconfirmed');

function itemTopic(items: BlueprintItem[], need: number, hint = false): TopicState {
  const l = live(items);
  const confirmed = l.filter((i) => i.status === 'confirmed').length;
  const proposed = l.length - confirmed;
  const required = Math.max(1, Math.min(need, l.length));
  const status = confirmed >= required ? 'covered' : l.length > 0 || hint ? 'partial' : 'missing';
  return { status, confirmed, proposed };
}

/**
 * Classifies the five critical topics (FR-01/02): covered when enough is confirmed,
 * partial when only proposed/incomplete, missing when absent, conflicting when an open conflict names the topic.
 */
export function computeTopics(bp: Blueprint): TopicMap {
  const mods = live(bp.modules);
  const modConfirmed = mods.filter((m) => m.status === 'confirmed').length;
  const map: TopicMap = {
    purpose: itemTopic(bp.goals, 1, bp.summary.trim().length > 0),
    targetUsers: itemTopic(bp.targetUsers, 1),
    coreFeatures: itemTopic(bp.coreFeatures, 2),
    modules: {
      status: mods.length === 0 ? 'missing' : modConfirmed === mods.length ? 'covered' : 'partial',
      confirmed: modConfirmed,
      proposed: mods.length - modConfirmed,
    },
    uiDirection: itemTopic(bp.uiDirection, 1),
  };
  for (const c of openConflicts(bp)) {
    if (c.topic) map[c.topic] = { ...map[c.topic], status: 'conflicting' };
  }
  return map;
}

/** Topics still needing work, in discovery order. */
export const uncoveredTopics = (topics: TopicMap): CriticalTopic[] =>
  TOPIC_ORDER.filter((t) => topics[t].status !== 'covered');

/** A journey is usable when it has at least two live steps. */
export const hasJourney = (bp: Blueprint) =>
  live(bp.journeys).some((j) => live(j.steps).length >= 2);

/**
 * Requirements readiness (FR-11): all five topics covered, a main journey exists,
 * and no unresolved conflict blocks a coherent frontend.
 */
export function assessReadiness(bp: Blueprint, topics = computeTopics(bp)): Readiness {
  const coreCovered = uncoveredTopics(topics).length === 0;
  const blockers: ReadinessBlocker[] = [];
  if (!coreCovered) blockers.push('topics');
  if (!hasJourney(bp)) blockers.push('journey');
  if (openConflicts(bp).length) blockers.push('conflicts');
  return { coreCovered, ready: blockers.length === 0, blockers };
}
