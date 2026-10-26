import { CRITICAL_TOPICS, type TopicMap } from '@go-ship/schemas';

/** Questions a topic usually still needs: a missing topic ~2 (ask + confirm), a partial one ~1. */
const LEFT = { covered: 0, partial: 1, conflicting: 1, missing: 2 } as const;

/**
 * "Question 3 of about 10": answers so far plus a rough count of what is left
 * (open topics, plus one for the structure check while modules are not covered).
 * Never below the current question number.
 */
export function estimateTotalQuestions(topics: TopicMap, answered: number, done: boolean): number {
  if (done) return answered;
  const left = CRITICAL_TOPICS.reduce((n, t) => n + LEFT[topics[t].status], 0);
  return answered + Math.max(1, left);
}
