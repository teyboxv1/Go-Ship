'use client';
import type { Round, RoundAnswer } from '@/lib/api-client/types';
import { grillDictionary } from '@/lib/i18n/grill-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { AssistantMessage } from './message';
import { QuestionItem } from './question-item';

/** The current question (one at a time — FR-03); tapping an answer sends it. */
export function RoundCard({
  round,
  answeredCount,
  estimatedTotal,
  busy,
  onSubmit,
}: {
  round: Round;
  answeredCount: number;
  estimatedTotal: number;
  busy: boolean;
  onSubmit: (answers: RoundAnswer[]) => void;
}) {
  const { lang } = useI18n();
  const g = grillDictionary[lang];
  return (
    <AssistantMessage>
      <ol className="space-y-3">
        {round.questions.map((q, i) => (
          <QuestionItem
            key={q.id}
            label={g.questionOf(answeredCount + i + 1, estimatedTotal)}
            question={q}
            disabled={busy}
            onAnswer={(d) => onSubmit([{ questionId: q.id, ...d }])}
          />
        ))}
      </ol>
      <p className="mt-2 text-xs text-ink-faint">{g.tapHint}</p>
    </AssistantMessage>
  );
}
