'use client';
import type { Answer } from '@go-ship/schemas';
import Link from 'next/link';
import type { Round, RoundAnswer } from '@/lib/api-client/types';
import { grillDictionary } from '@/lib/i18n/grill-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { AnswerPair } from './answer-pair';
import { DoneCard } from './done-card';
import { AssistantMessage, Thinking } from './message';
import { RoundCard } from './round-card';

export interface GrillThreadProps {
  answers: Answer[];
  round: Round | null;
  estimatedTotal: number;
  reviewIds: string[];
  busy: boolean;
  thinking: boolean;
  exploring: boolean;
  /** Finished Grill Up: read-only answers and a note instead of the done card. */
  locked: boolean;
  nextHref: string;
  onAnswer: (answers: RoundAnswer[]) => void;
  onEditAnswer: (answerId: string, value: string) => void;
  onContinue: (acknowledge: boolean) => void;
  onExplore: () => void;
}

/** Left panel of Grill Up: previous Q&A (editable — FR-14), the current question, or the completion card. */
export function GrillThread({
  answers,
  round,
  estimatedTotal,
  reviewIds,
  busy,
  thinking,
  exploring,
  locked,
  nextHref,
  onAnswer,
  onEditAnswer,
  onContinue,
  onExplore,
}: GrillThreadProps) {
  const { t, lang } = useI18n();
  const g = grillDictionary[lang];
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
              busy={busy || locked}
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
          estimatedTotal={estimatedTotal}
          busy={busy}
          onSubmit={onAnswer}
        />
      )}
      {locked && (
        <AssistantMessage>
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-5">
            <p className="font-semibold tracking-tight text-[17px] text-ink">✓ {g.finishedTitle}</p>
            <p className="mt-1 text-sm text-ink-soft">{g.finishedBody}</p>
            <Link
              href={nextHref}
              className="mt-3 inline-flex h-9 items-center rounded-xl bg-accent px-4 text-sm font-medium text-on-accent hover:bg-white"
            >
              {g.openNext} →
            </Link>
          </div>
        </AssistantMessage>
      )}
      {round?.done && !thinking && !locked && (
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
