'use client';
import Link from 'next/link';
import { DesignDirectionPanel } from '@/features/design-direction';
import { Thinking } from '@/features/workspace/components/message';
import { ErrorState, Loading } from '@/components/ui/state';
import { techDictionary } from '@/lib/i18n/tech-dictionary';
import { useI18n } from '@/lib/i18n/language-provider';
import { AnswerHistory } from '../components/answer-history';
import { BuildChecksPanel } from '@/features/build-checks';
import { FollowUpPanel } from '../components/follow-up-panel';
import { ProgressHeader } from '../components/progress-header';
import { PromptPanel } from '../components/prompt-panel';
import { QuestionCard } from '../components/question-card';
import { StackSummary } from '../components/stack-summary';
import { useTechGrill } from '../hooks/use-tech-grill';

/** Module 03 Tech Grill: five required questions → optional questions → Tech Stack review → prompt. */
export function TechGrillContainer({ projectId }: { projectId: string }) {
  const { lang } = useI18n();
  const d = techDictionary[lang];
  const g = useTechGrill(projectId);
  const v = g.view;
  const busy = g.busy !== null;
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-serif text-2xl text-ink">{d.title}</h1>
          <p className="text-sm text-ink-soft">{d.intro}</p>
        </div>
        <Link
          href={`/projects/${encodeURIComponent(projectId)}`}
          className="text-sm text-accent underline"
        >
          ← {d.backToGrill}
        </Link>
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
      {!v && g.busy === 'loading' && <Loading />}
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
          {(v.phase === 'review' || v.phase === 'confirmed') && (
            <StackSummary
              tech={v.technicalBlueprint}
              busy={busy}
              onCustomize={g.customize}
              onAccept={g.accept}
              onBack={g.backToQuestions}
            />
          )}
          {v.phase === 'confirmed' && (
            <>
              <DesignDirectionPanel projectId={projectId} onChanged={g.clearPrompt} />
              <PromptPanel
                prompt={g.prompt}
                files={g.files}
                busy={busy}
                generating={g.busy === 'prompt'}
                onGenerate={g.generatePrompt}
                onBack={g.backToQuestions}
              />
              {g.prompt && (
                <BuildChecksPanel projectId={projectId} totalPhases={g.prompt.phases.length} />
              )}
              <FollowUpPanel
                followUps={g.followUps}
                busy={busy}
                writing={g.busy === 'followup'}
                onWrite={g.writeFollowUp}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
