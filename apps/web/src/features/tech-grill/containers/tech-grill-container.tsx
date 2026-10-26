'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { notifyProgress, stepHref } from '@/features/project-steps';
import { Thinking } from '@/features/workspace/components/message';
import { ErrorState, Loading } from '@/components/ui/state';
import { stepsDictionary } from '@/lib/i18n/steps-dictionary';
import { techDictionary } from '@/lib/i18n/tech-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { AnswerHistory } from '../components/answer-history';
import { ProgressHeader } from '../components/progress-header';
import { QuestionCard } from '../components/question-card';
import { StackSummary } from '../components/stack-summary';
import { useTechGrill } from '../hooks/use-tech-grill';

/** Module 03 Tech step: five required questions → optional questions → Tech Stack review → confirm. */
export function TechGrillContainer({ projectId }: { projectId: string }) {
  const { lang } = useI18n();
  const d = techDictionary[lang];
  const sd = stepsDictionary[lang];
  const g = useTechGrill(projectId);
  const v = g.view;
  const busy = g.busy !== null;
  const confirmed = v?.phase === 'confirmed';
  useEffect(() => {
    if (v) notifyProgress();
  }, [v?.phase, v]);
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <h1 className="font-semibold tracking-tight text-xl text-ink">{d.title}</h1>
        <p className="text-sm text-ink-soft">{d.intro}</p>
      </div>
      {g.error && (
        <ErrorState
          message={g.error.message}
          action={
            <button className="underline" onClick={g.error.retry}>
              OK
            </button>
          }
        />
      )}
      {!v && g.busy === 'loading' && <Loading label={sd.loading} />}
      {v && (
        <>
          <ProgressHeader
            answered={v.progress.answered}
            total={v.progress.total}
            level={v.technicalBlueprint.detailLevel}
            busy={busy}
            onLevel={g.setDetail}
          />
          <AnswerHistory history={v.history} busy={busy} onChange={g.answer} />
          {g.busy === 'saving' && !v.question && <Thinking label={d.thinking} />}
          {v.question && (
            <QuestionCard
              question={v.question}
              busy={busy}
              onAnswer={(value, detail) => g.answer(v.question!.id, value, detail)}
              onSkip={() => g.skip(v.question!.id)}
              onContinue={g.continueWithRecommendations}
            />
          )}
          {(v.phase === 'review' || confirmed) && (
            <StackSummary
              tech={v.technicalBlueprint}
              busy={busy}
              onCustomize={g.customize}
              onAccept={g.accept}
              onBack={g.backToQuestions}
            />
          )}
          {confirmed && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-5">
              <div>
                <p className="font-semibold tracking-tight text-[17px] text-ink">
                  ✓ {d.confirmedTitle}
                </p>
                <p className="text-sm text-ink-soft">{d.confirmedBody}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  className="h-10 rounded-xl px-3 text-sm text-ink-faint hover:bg-hover"
                  disabled={busy}
                  onClick={g.backToQuestions}
                >
                  ← {d.back}
                </button>
                <Link
                  href={stepHref(projectId, 'design')}
                  className="inline-flex h-10 items-center rounded-xl bg-accent px-4 text-sm font-medium text-on-accent hover:bg-white"
                >
                  {sd.next}: {sd.steps.design} →
                </Link>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
