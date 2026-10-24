import {
  MANDATORY_TECH,
  type Expertise,
  type MandatoryTech,
  type TechAnswer,
  type TechCopyLang,
  type TechQuestion,
  type TechQuestionCopy,
  type TechState,
} from '@go-ship/schemas';

export const fillCopy = (s: string, vars: Record<string, string> = {}) =>
  s.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);

function render(
  id: string,
  kind: TechQuestion['kind'],
  topic: string,
  c: TechQuestionCopy,
  level: Expertise,
): TechQuestion {
  return {
    id,
    kind,
    topic,
    title: c.title,
    text: c.text[level] ?? c.text.default,
    whyAsking: c.whyAsking,
    answerType: c.answerType,
    options: c.options,
    allowOther: c.allowOther,
    prefill: null,
    recommended: null,
  };
}

/** Mandatory question with level-adapted wording (FR-04). Ids are the topic names. */
export const mandatoryQuestion = (id: MandatoryTech, copy: TechCopyLang, level: Expertise) =>
  render(id, 'mandatory', id, copy.mandatory[id]!, level);

/** Dynamic question for a topic (FR-03). Id is `dyn:<topic>`. */
export const dynamicQuestion = (topic: string, copy: TechCopyLang, level: Expertise) =>
  render(`dyn:${topic}`, 'dynamic', topic, copy.dynamic[topic]!, level);

export const answerFor = (s: TechState, id: string): TechAnswer | undefined =>
  s.answers.find((a) => a.questionId === id);

/** First mandatory question without an answer (they cannot be skipped — BR-02). */
export const nextMandatory = (s: TechState): MandatoryTech | null =>
  MANDATORY_TECH.find((id) => !answerFor(s, id)) ?? null;

/** Value of a mandatory answer ('' when unanswered). */
export const mandatoryValue = (s: TechState, id: MandatoryTech) => answerFor(s, id)?.value ?? '';

/** Option values a question accepts; free text is accepted where "Other" or text answers are allowed. */
export function isValidAnswer(q: TechQuestion, value: string, detail: string): boolean {
  const v = value.trim();
  if (q.answerType === 'text') return v.length > 0;
  const values = v.split('\n').filter(Boolean);
  if (!values.length) return false;
  const known = new Set(q.options.map((o) => o.value));
  if (values.every((x) => known.has(x))) return q.answerType === 'multi' || values.length === 1;
  return q.allowOther && (v.length > 0 || detail.trim().length > 0);
}
