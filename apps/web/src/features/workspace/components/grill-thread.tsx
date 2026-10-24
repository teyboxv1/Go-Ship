'use client';
import type { Answer } from '@go-ship/schemas';
import type { Round, RoundAnswer } from '@/lib/api-client/types';
import { useI18n } from '@/lib/i18n/language-provider';
import { AnswerPair } from './answer-pair';
import { DoneCard } from './done-card';
import { Thinking } from './message';
import { RoundCard } from './round-card';

export interface GrillThreadProps {
  answers: Answer[];
  round: Round | null;
  reviewIds: string[];
  busy: boolean;
  thinking: boolean;
  exploring: boolean;
  onAnswer: (answers: RoundAnswer[]) => void;
  onEditAnswer: (answerId: string, value: string) => void;
  onContinue: (acknowledge: boolean) => void;
  onExplore: () => void;
}

/** Left panel of Grill Up: previous Q&A (editable — FR-14), the current question, or the completion card. */
export function GrillThread({
  answers,
  round,
  reviewIds,
  busy,
  thinking,
  exploring,
  onAnswer,
  onEditAnswer,
  onContinue,
  onExplore,
}: GrillThreadProps) {
  const { t } = useI18n();
  return (
    <>
      {answers.length > 0 && (
        <ol className="space-y-1">
          {answers.map((a, i) => (
            <AnswerPair
              key={a.id}
              index={i + 1}
              answer={a}
              needsReview={reviewIds.includes(a.questionId)}
              busy={busy}
              onEdit={onEditAnswer}
            />
          ))}
        </ol>
      )}
      {thinking && <Thinking label={t.thinking} />}
      {round && !round.done && !thinking && (
        <RoundCard
          key={round.questions.map((q) => q.id).join()}
          round={round}
          answeredCount={answers.length}
          busy={busy}
          onSubmit={onAnswer}
        />
      )}
      {round?.done && !thinking && (
        <DoneCard
          readiness={round.readiness}
          advanced={exploring}
          busy={busy}
          onContinue={onContinue}
          onExplore={onExplore}
        />
      )}
    </>
  );
}
