import type {
  Answer,
  Blueprint,
  CriticalTopic,
  GrillContext,
  Question,
  QuestionTemplate,
  TopicMap,
} from '@go-ship/schemas';
import { TOPIC_ORDER } from '../topics/compute-topics';
import { bankFor, renderQuestion } from './select-next';

/**
 * Offline critical discovery: the next bank question for the first uncovered topic
 * (Modules is covered by confirming the generated structure, so it is never asked here).
 * Returns null when no unanswered question is left for any uncovered topic.
 */
export function selectTopicQuestion(
  bank: QuestionTemplate[],
  answers: Answer[],
  ctx: GrillContext,
  bp: Blueprint,
  topics: TopicMap,
): Question | null {
  const answered = new Set(answers.map((a) => a.questionId));
  const order = new Map<CriticalTopic, number>(TOPIC_ORDER.map((t, i) => [t, i]));
  const next = bankFor(bank, ctx)
    .filter((q) => q.topic && q.topic !== 'modules' && topics[q.topic].status !== 'covered')
    .filter((q) => !answered.has(q.id) && q.dependsOn.every((d) => answered.has(d)))
    .sort(
      (a, b) =>
        order.get(a.topic!)! - order.get(b.topic!)! ||
        b.priority - a.priority ||
        a.id.localeCompare(b.id),
    )[0];
  return next ? renderQuestion(next, ctx, bp) : null;
}
