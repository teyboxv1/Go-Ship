'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Round, RoundAnswer } from '@/lib/api-client/types';
import { useI18n } from '@/lib/i18n/language-provider';
import { AssistantMessage } from './message';
import { QuestionItem, type Draft } from './question-item';

/** A grill-me round: the whole frontier at once; send any subset of answers. */
export function RoundCard({
  round,
  busy,
  onSubmit,
}: {
  round: Round;
  busy: boolean;
  onSubmit: (answers: RoundAnswer[]) => void;
}) {
  const { t } = useI18n();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const answers = round.questions.flatMap((q) =>
    drafts[q.id] ? [{ questionId: q.id, ...drafts[q.id]! }] : [],
  );
  const n = round.questions.length;
  return (
    <AssistantMessage>
      <div>
        <p className="font-serif text-lg text-ink">{t.roundTitle(round.number)}</p>
        <p className="text-sm text-ink-faint">{t.roundIntro}</p>
      </div>
      <ol className="space-y-3">
        {round.questions.map((q, i) => (
          <QuestionItem
            key={q.id}
            index={i + 1}
            question={q}
            draft={drafts[q.id] ?? null}
            disabled={busy}
            onDraft={(d) => setDrafts((all) => ({ ...all, [q.id]: d }))}
          />
        ))}
      </ol>
      <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-2 bg-gradient-to-t from-canvas via-canvas to-transparent px-1 pb-1 pt-4">
        <Button disabled={busy || answers.length === 0} onClick={() => onSubmit(answers)}>
          {t.submitRound(answers.length, n)}
        </Button>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() =>
            onSubmit(
              round.questions.map((q) =>
                drafts[q.id]
                  ? { questionId: q.id, ...drafts[q.id]! }
                  : { questionId: q.id, accept: true },
              ),
            )
          }
        >
          {t.acceptAll}
        </Button>
      </div>
    </AssistantMessage>
  );
}
